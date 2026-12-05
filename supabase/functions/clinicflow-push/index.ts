import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,x-client-info,content-type,x-push-cron","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const url=Deno.env.get("SUPABASE_URL")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,svc=createClient(url,serviceKey,{auth:{persistSession:false}});
function b64url(v:Uint8Array){let s="";for(const c of v)s+=String.fromCharCode(c);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}
async function accessToken(){const raw=Deno.env.get("FIREBASE_SERVICE_ACCOUNT");if(!raw)throw new Error("Firebase service account secret is not configured");const sa=JSON.parse(raw),now=Math.floor(Date.now()/1000),h=b64url(new TextEncoder().encode(JSON.stringify({alg:"RS256",typ:"JWT"}))),c=b64url(new TextEncoder().encode(JSON.stringify({iss:sa.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}))),unsigned=h+"."+c,pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,""),key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]),sig=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned))),jwt=unsigned+"."+b64url(sig),r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt})}),j=await r.json();if(!r.ok||!j.access_token)throw new Error("Firebase OAuth failed: "+(j.error_description||j.error||r.status));return{token:j.access_token,project:sa.project_id}}
async function sendToClinic(clinic,title,body,link,roles){const [{data:devices,error:dErr},{data:profiles,error:pErr},{data:clinicInfo,error:cErr}]=await Promise.all([svc.from("push_devices").select("token,user_id,channel_id").eq("clinic",clinic),svc.from("profiles").select("id,role,status,clinic").eq("status","approved"),svc.from("clinics").select("display_name,name,logo_url,brand,brand_color").eq("id",clinic).maybeSingle()]);if(dErr||pErr||cErr)throw dErr||pErr||cErr;const allowed=new Set((roles||["admin","reception","doctor"]).map(String)),ids=new Set(profiles.filter(p=>(p.clinic===clinic||p.role==="master")&&allowed.has(p.role)).map(p=>p.id)),tokens=[...new Set(devices.filter(d=>ids.has(d.user_id)).map(d=>d.token))];if(!tokens.length)return{sent:0};const logo=typeof clinicInfo?.logo_url==="string"&&/^https:\/\//i.test(clinicInfo.logo_url)?clinicInfo.logo_url:undefined,auth=await accessToken();let sent=0,dead=[];for(const token of tokens){const notification:any={title,body};if(logo)notification.image=logo;const device=devices.find((d:any)=>d.token===token),androidNotification:any={channel_id:device?.channel_id||"clinicflow-notices",icon:"ic_stat_clinicflow"};if(logo)androidNotification.image=logo;const r=await fetch("https://fcm.googleapis.com/v1/projects/"+auth.project+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},body:JSON.stringify({message:{token,notification,data:{title,body,url:link||"/",...(logo?{image:logo}:{})},android:{priority:"HIGH",notification:androidNotification},apns:{payload:{aps:{sound:"default"}}}}})});if(r.ok)sent++;else if(r.status===404||r.status===400)dead.push(token);else console.warn("FCM error",r.status,await r.text())}if(dead.length)await svc.from("push_devices").delete().in("token",dead);return{sent,invalid:dead.length,branded:!!logo}}
async function sendToAllCustomers(title:string,body:string,link:string,roles:string[],imageUrl?:string){
  const [{data:devices,error:dErr},{data:profiles,error:pErr}]=await Promise.all([
    svc.from("push_devices").select("token,user_id,clinic,channel_id"),
    svc.from("profiles").select("id,role,status").eq("status","approved")
  ]);
  if(dErr||pErr)throw dErr||pErr;
  const allowed=new Set(roles);
  const ids=new Set((profiles||[]).filter(p=>allowed.has(p.role)).map(p=>p.id));
  const tokens=[...new Set((devices||[]).filter(d=>ids.has(d.user_id)).map(d=>d.token))];
  if(!tokens.length)return {sent:0,invalid:0};
  const auth=await accessToken();let sent=0,invalid=0,errors=0;const deadTokens:string[]=[];
  for(const token of tokens){
    const notification:any={title,body};if(imageUrl)notification.image=imageUrl;
    const device=(devices||[]).find((d:any)=>d.token===token),androidNotification:any={channel_id:device?.channel_id||"clinicflow-notices",icon:"ic_stat_clinicflow"};if(imageUrl)androidNotification.image=imageUrl;
    const r=await fetch("https://fcm.googleapis.com/v1/projects/"+auth.project+"/messages:send",{
      method:"POST",headers:{Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},
      body:JSON.stringify({message:{token,notification,data:{title,body,url:link,...(imageUrl?{image:imageUrl}:{})},android:{priority:"HIGH",notification:androidNotification},apns:{payload:{aps:{sound:"default"}}}}})
    });
    if(r.ok)sent++;
    else if(r.status===404||r.status===400){invalid++;deadTokens.push(token);}
    else {errors++;console.warn("FCM broadcast error",r.status,await r.text())}
  }
  if(deadTokens.length)await svc.from("push_devices").delete().in("token",deadTokens)
  return {sent,invalid,errors};
}
const allowedRoles=["master","admin","doctor","reception","pharmacy"];
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply(405,{error:"POST only"});let b:any={};try{b=await req.json()}catch{return reply(400,{error:"Bad JSON"})}
if(b.action==="dispatch"){const secret=Deno.env.get("PUSH_CRON_SECRET");if(!secret||req.headers.get("x-push-cron")!==secret)return reply(401,{error:"Cron secret required"});const {data:rows,error}=await svc.from("records").select("clinic,id,data").eq("kind","notify").limit(1000);if(error)return reply(500,{error:error.message});let sentTotal=0,processed=0;for(const row of rows||[]){const n=row.data;if(n?.kind!=="schedule"||n.state!=="pending"||!n.due||n.due>Date.now())continue;try{const r=await sendToClinic(row.clinic,n.title||"ClinicFlow reminder",n.body||"",n.link||"/",n.target_roles||["admin","reception","doctor"]);n.sentAt=Date.now();n.sentCount=(n.sentCount||0)+(r.sent||0);if(n.repeat==="daily")n.due+=86400000;else if(n.repeat==="weekly")n.due+=604800000;else n.state="sent";await svc.from("records").update({data:n,updated_at:new Date().toISOString()}).eq("clinic",row.clinic).eq("kind","notify").eq("id",row.id);sentTotal+=r.sent||0;processed++}catch(e){console.warn("dispatch failed",row.id,e);n.last_error=String(e).slice(0,220);await svc.from("records").update({data:n,updated_at:new Date().toISOString()}).eq("clinic",row.clinic).eq("kind","notify").eq("id",row.id)}}return reply(200,{processed,sent:sentTotal})}
const auth=req.headers.get("Authorization");if(!auth)return reply(401,{error:"Auth required"});const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"",client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}}),{data:{user},error}=await client.auth.getUser();if(error||!user)return reply(401,{error:"Session invalid"});const {data:profile}=await svc.from("profiles").select("role,status,clinic").eq("id",user.id).single();if(!profile||profile.status!=="approved")return reply(403,{error:"Approved profile required"});
if(b.action==="broadcast"){
  if(profile.role!=="master")return reply(403,{error:"MASTER_ONLY"});
  const title=String(b.title||"").trim(),body=String(b.body||"").trim(),link=String(b.link||"/").trim();
  const roles=Array.isArray(b.target_roles)?b.target_roles.map(String):["admin","reception","doctor","pharmacy"];
  if(!title||!body)return reply(400,{error:"Title and message required"});
  if(title.length>140||body.length>2000)return reply(400,{error:"Title or message is too long"});
  if(!link.startsWith("/")||link.startsWith("//"))return reply(400,{error:"Use an internal ClinicFlow link starting with /"});
  if(!roles.length||roles.some((r:string)=>!["admin","reception","doctor","pharmacy"].includes(r)))return reply(400,{error:"Invalid target roles"});
  const imageUrl=b.image_url?String(b.image_url):null;
  if(imageUrl&&!/^https:\/\//i.test(imageUrl))return reply(400,{error:"Image URL must use HTTPS"});
  const {data:announcement,error:insertError}=await svc.from("master_announcements").insert({
    title,body,link,image_url:imageUrl,target_roles:roles,status:"published",starts_at:new Date().toISOString(),created_by:user.id
  }).select("id").single();
  if(insertError)return reply(500,{error:"Could not save announcement: "+insertError.message});
  try{
    const result=await sendToAllCustomers(title,body,link,roles,imageUrl||undefined);
    await svc.from("master_announcements").update({push_sent:result.sent}).eq("id",announcement.id);
    return reply(200,{ok:true,id:announcement.id,...result,in_app:true});
  }catch(e){
    const message=String(e).slice(0,500);
    await svc.from("master_announcements").update({push_error:message}).eq("id",announcement.id);
    return reply(200,{ok:true,id:announcement.id,sent:0,in_app:true,push_error:message});
  }
}
const clinic=b.clinic||profile.clinic;if(!clinic)return reply(400,{error:"Clinic required"});if(profile.role!=="master"&&clinic!==profile.clinic)return reply(403,{error:"Clinic access denied"});
if(b.action==="schedule"){const n=b.notification,admin=["admin","master"].includes(profile.role),automatic=b.source==="automatic"&&["doctor","reception"].includes(profile.role)&&String(n?.id||"").startsWith("auto-");if(!admin&&!automatic)return reply(403,{error:"Admin/Master scheduling or approved automatic reminder only"});if(!n?.id||!n?.due||!n.title||!n.body)return reply(400,{error:"Schedule fields missing"});if(automatic&&(!Array.isArray(n.target_roles)||n.target_roles.some((r:string)=>!["admin","reception","doctor"].includes(r))))return reply(400,{error:"Automatic reminder recipients invalid"});const {error:e}=await svc.from("records").upsert({clinic,kind:"notify",id:n.id,data:{...n,target_roles:n.target_roles||["admin","reception","doctor"]},updated_at:new Date().toISOString()});return e?reply(500,{error:e.message}):reply(200,{ok:true})}
if(b.action==="send"){if(!allowedRoles.includes(profile.role))return reply(403,{error:"Role not allowed"});if(!b.title||!b.body)return reply(400,{error:"Title and message required"});const permitted=["master","admin","reception","doctor"];const roles=(b.target_roles||["admin","reception","doctor"]).filter((r:string)=>permitted.includes(r));if(!roles.length)return reply(400,{error:"Invalid notification target"});try{return reply(200,await sendToClinic(clinic,b.title,b.body,b.url||"/",roles))}catch(e){return reply(500,{error:String(e)})}}
return reply(400,{error:"Unknown action"})});
