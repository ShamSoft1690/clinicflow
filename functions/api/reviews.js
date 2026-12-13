const PRODUCTS=new Set(["clenqi","restaurant-pos-qr","garments-inventory-erp","numvid","navanum","wedding-chronicle","medvault","productivitytracker","other"]);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n)=>String(v||"").trim().replace(/[<>]/g,"").slice(0,n);
async function hash(v){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequest({request,env}){
 const url=new URL(request.url),db=env.REVIEWS_DB;if(!db)return json({error:"Review service is not configured."},503);
 if(request.method==="GET"){
  if(url.searchParams.get("admin")==="1"){if(!env.ADMIN_REVIEW_KEY||request.headers.get("x-admin-key")!==env.ADMIN_REVIEW_KEY)return json({error:"Unauthorized"},401);const r=await db.prepare("SELECT id,product,reviewer_name,country,rating,review_title,review_body,status,created_at FROM reviews ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,created_at DESC LIMIT 250").all();return json({reviews:r.results||[]})}
  const p=url.searchParams.get("product");if(p&&!PRODUCTS.has(p))return json({error:"Unknown product."},400);
  const r=p?await db.prepare("SELECT id,product,reviewer_name,country,rating,review_title,review_body,created_at FROM reviews WHERE status='approved' AND product=? ORDER BY created_at DESC LIMIT 100").bind(p).all():await db.prepare("SELECT id,product,reviewer_name,country,rating,review_title,review_body,created_at FROM reviews WHERE status='approved' ORDER BY created_at DESC LIMIT 100").all();
  const s=p?await db.prepare("SELECT COUNT(*) AS count,ROUND(AVG(rating),1) AS average FROM reviews WHERE status='approved' AND product=?").bind(p).first():await db.prepare("SELECT COUNT(*) AS count,ROUND(AVG(rating),1) AS average FROM reviews WHERE status='approved'").first();
  return json({reviews:r.results||[],count:s?.count||0,average:s?.average||0})
 }
 if(request.method==="POST"){
  let d;try{d=await request.json()}catch{return json({error:"Invalid request."},400)}
  if(d.website)return json({ok:true},202);
  const p=clean(d.product,48),n=clean(d.name,70),c=clean(d.country,60),t=clean(d.title,100),b=clean(d.body,1200),rating=Number(d.rating);
  if(!PRODUCTS.has(p)||n.length<2||t.length<4||b.length<20||!Number.isInteger(rating)||rating<1||rating>5)return json({error:"Please complete all fields. Review text must be at least 20 characters."},400);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown",ih=await hash(ip+(env.RATE_SALT||env.ADMIN_REVIEW_KEY||"shamsoft-review"));
  const recent=await db.prepare("SELECT COUNT(*) AS n FROM review_rate_limits WHERE ip_hash=? AND created_at>datetime('now','-1 hour')").bind(ih).first();
  if((recent?.n||0)>=4)return json({error:"Please wait before submitting another review."},429);
  await db.prepare("INSERT INTO review_rate_limits(ip_hash) VALUES(?)").bind(ih).run();
  await db.prepare("DELETE FROM review_rate_limits WHERE created_at<datetime('now','-2 days')").run();
  await db.prepare("INSERT INTO reviews(product,reviewer_name,country,rating,review_title,review_body,status) VALUES(?,?,?,?,?,?,'pending')").bind(p,n,c,rating,t,b).run();
  return json({ok:true,message:"Thank you. Your review has been submitted for moderation."},201)
 }
 if(request.method==="PATCH"){
  if(!env.ADMIN_REVIEW_KEY||request.headers.get("x-admin-key")!==env.ADMIN_REVIEW_KEY)return json({error:"Unauthorized"},401);
  let d;try{d=await request.json()}catch{return json({error:"Invalid request."},400)}
  const id=Number(d.id),status=d.status;if(!Number.isInteger(id)||id<1||!["approved","rejected"].includes(status))return json({error:"Invalid moderation action."},400);
  await db.prepare("UPDATE reviews SET status=?,approved_at=CASE WHEN ?='approved' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END WHERE id=?").bind(status,status,id).run();return json({ok:true})
 }
 return json({error:"Method not allowed."},405)
}