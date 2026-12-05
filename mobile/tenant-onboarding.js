import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
/* ClinicFlow tenant onboarding + subscription controls */
(function(){
  'use strict';
  const $id=id=>document.getElementById(id);
  let selectedClinic='',selectedName='',selectedRole='doctor',subLoading=false,blockedSubscription=null,invitationVerified=false,qrStream=null,qrFrame=0;
  const originalAuth=auth;
  const escCF=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const isRoot=()=>location.pathname==='/'||location.pathname==='/index.html';
  function switchStorageTenant(id){
    const next='clinicflow-v1:'+(id||'default');
    if(K===next)return;
    K=next;
    try{const cached=JSON.parse(localStorage.getItem(K));S=cached&&cached.docs?mig(cached):seed()}catch(e){S=seed()}
    S=mig(S);
  }
  function setClinicBrand(row){
    if(!row)return;
    selectedClinic=row.clinic_id||row.id||'';
    selectedName=row.clinic_name||row.display_name||row.name||selectedClinic;
    switchStorageTenant(selectedClinic);
    CL.clinic=selectedClinic; CLA=selectedClinic;
    CLIST=[{...row,id:selectedClinic,name:selectedName,display_name:selectedName}];
    S.clinic=selectedName;
    S.cfg={...S.cfg,brand:row.brand||'ClinicFlow',logo:row.logo_url||'',color:row.brand_color||'#0D9488'};
    try{localStorage.setItem('cf_join_clinic',selectedClinic)}catch(e){}
    icon();
  }
  async function resolveCode(code,forSignup=false){
    if(!sb)return toast('Clinic server is not connected. Please retry.');
    if(!String(code||'').trim())return toast('Enter your invitation code.');
    const {data,error}=await sb.rpc('resolve_clinic_code',{p_code:String(code).trim()});
    const row=Array.isArray(data)?data[0]:data;
    if(error||!row)return toast('Invitation code not found or expired. Ask your clinic administrator for a valid code.');
    setClinicBrand(row); invitationVerified=true;
    if(forSignup){AU={s:'up',st:1};D={rl:'doctor'};}else{AU={s:'in'};D={};}
    render();toast(forSignup?'Invitation verified. Complete your account details.':selectedName+' selected. You can now sign in or create your account.');return true;
  }
  async function acceptInvitation(raw){
    const value=String(raw||'').trim();if(!value)return toast('Scan a clinic QR code or enter the invitation code.');
    let u;try{u=new URL(value,location.origin)}catch(e){}
    const match=(u?.pathname||value).match(/\/c\/([a-z0-9-]+)/i);
    if(match){
      const id=decodeURIComponent(match[1]);
      const {data,error}=await sb.rpc('resolve_clinic_code',{p_code:id});
      const row=Array.isArray(data)?data[0]:data;
      if(error||!row)return toast('This clinic invitation link is invalid or expired. Ask your administrator for a fresh link.');
      setClinicBrand(row);
      invitationVerified=true;AU={s:'up',st:1};D={rl:'doctor'};render();toast('Clinic invitation verified. Complete your account details.');return;
    }
    return resolveCode(value,true);
  }
  function invitationScreen(){
    return '<div class="auth-shell"><section class="auth-visual"><div class="auth-brand">'+mark(42)+'<span>ClinicFlow</span></div><div class="auth-copy"><span class="auth-kicker">SECURE CLINIC INVITATION</span><h2>Join your<br><em>clinic team.</em></h2><p>New accounts can only be created with a valid clinic invitation. Scan your clinic QR code or enter the invitation code shared by your administrator.</p><div class="auth-feature"><span>✓</span><div><b>Verified clinic access</b><small>Your account is linked to the invited clinic</small></div></div></div></section><section class="auth-panel"><div class="auth-mobile-brand">'+mark(32)+'<b>ClinicFlow</b></div><div class="ac"><div class="auth-heading"><h1>Clinic invitation</h1><p>Verify your invitation before creating an account.</p></div><div class="box auth-form"><label>Invitation code<input id="cf-invite-code" autocomplete="off" autocapitalize="characters" placeholder="Enter invitation code"></label><p><button class="btn p" id="cf-invite-verify" style="width:100%">Verify invitation code</button></p><div class="auth-divider"><span>or</span></div><button class="btn" id="cf-invite-scan" style="width:100%">Scan clinic QR code</button><p class="mut" style="font-size:12px;text-align:center">Allow camera access when prompted. You can also open the invitation link shared by your clinic.</p><button class="btn" id="cf-invite-back" style="width:100%">Back to sign in</button></div><div class="auth-trust">Only valid clinic invitations can continue to registration</div></div></section></div>';
  }
  async function stopQrScan(){
    if(qrFrame)cancelAnimationFrame(qrFrame);qrFrame=0;
    if(qrStream){qrStream.getTracks().forEach(t=>t.stop());qrStream=null;}
    document.getElementById('cf-invite-scanner')?.remove();
  }
  async function startQrScan(){
    if(!navigator.mediaDevices?.getUserMedia)return toast('Camera scanning is unavailable. Enter the invitation code manually.');
    if(!('BarcodeDetector' in window))return toast('QR scanning is not supported by this device browser. Enter the invitation code manually.');
    try{
      const detector=new BarcodeDetector({formats:['qr_code']});
      const modal=document.createElement('div');modal.id='cf-invite-scanner';modal.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(3,12,24,.94);display:grid;place-items:center;padding:18px;color:#fff;text-align:center';
      modal.innerHTML='<section style="width:min(100%,460px)"><h2 style="color:#fff">Scan clinic invitation</h2><video id="cf-invite-video" autoplay playsinline muted style="width:100%;border-radius:16px;background:#000;max-height:62vh;object-fit:cover"></video><p>Hold the QR code inside the camera view.</p><button id="cf-invite-cancel" class="btn">Cancel scan</button></section>';
      document.body.appendChild(modal);modal.querySelector('#cf-invite-cancel').onclick=stopQrScan;
      qrStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const video=modal.querySelector('video');video.srcObject=qrStream;await video.play();
      const tick=async()=>{if(!qrStream||!modal.isConnected)return;try{const codes=await detector.detect(video);if(codes.length){const raw=codes[0].rawValue;await stopQrScan();await acceptInvitation(raw);return}}catch(e){}qrFrame=requestAnimationFrame(tick)};
      qrFrame=requestAnimationFrame(tick);
    }catch(e){await stopQrScan();toast('Could not open the camera. Check camera permission or enter the invitation code manually.');}
  }
  document.addEventListener('click',e=>{if(e.target.closest('[data-au="up"]'))invitationVerified=false;},true);
  function rootJoinScreen(){
    return '<div class="auth-shell"><section class="auth-visual"><div class="auth-brand">'+mark(42)+'<span>ClinicFlow</span></div><div class="auth-copy"><span class="auth-kicker">ONE PLATFORM · YOUR CLINIC</span><h2>Welcome to<br><em>ClinicFlow.</em></h2><p>Join your own clinic securely. Your clinic name, staff access and workspace load automatically.</p><div class="auth-feature"><span>✓</span><div><b>Clinic-specific access</b><small>Your account stays linked to your clinic</small></div></div><div class="auth-feature"><span>✓</span><div><b>Secure onboarding</b><small>Use an invitation link, QR code or clinic code</small></div></div></div></section><section class="auth-panel"><div class="auth-mobile-brand">'+mark(32)+'<b>ClinicFlow</b></div><div class="ac"><div class="auth-heading"><h1>Join your clinic</h1><p>Open the clinic invitation link or enter the code shared by your clinic.</p></div><div class="box auth-form"><label>Clinic code<input id="cf-join-code" autocomplete="off" autocapitalize="characters" placeholder="Enter clinic code"></label><p><button class="btn p" id="cf-resolve-code" style="width:100%">Find my clinic</button></p><div class="auth-divider"><span>or</span></div><p class="mut" style="text-align:center;font-size:13px">Have a clinic invitation link? Open it directly to continue.</p><button class="btn" id="cf-master-mode" style="width:100%">Master login</button></div><div class="auth-trust">Secure, private access to your clinic workspace</div></div></section></div>';
  }
  function selectedRootScreen(){
    const roles=[['doctor','Doctor'],['pharmacy','Pharmacy staff'],['reception','Reception staff'],['admin','Clinic administrator']];
    return '<div class="auth-shell"><section class="auth-visual"><div class="auth-brand">'+mark(42)+'<span>ClinicFlow</span></div><div class="auth-copy"><span class="auth-kicker">YOUR CLINIC WORKSPACE</span><h2>'+escCF(selectedName||S.clinic)+'<br><em>Care that flows.</em></h2><p>Sign in with the account registered by your clinic. ClinicFlow will open your assigned clinic automatically.</p><div class="auth-feature"><span>✓</span><div><b>Automatic clinic routing</b><small>No Master login required for clinic staff</small></div></div></div></section><section class="auth-panel"><div class="auth-mobile-brand">'+mark(32)+'<b>ClinicFlow</b></div><div class="ac"><div class="auth-heading"><h1>Welcome back</h1><p>'+escCF(selectedName||'Your clinic')+' · Secure staff sign in</p></div><div class="box auth-form"><label>Sign in as<select id="cf-role">'+roles.map(([v,t])=>'<option value="'+v+'" '+(v===selectedRole?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Email<input id="cf-email" type="email" autocomplete="username" value="'+escCF(D.em||'')+'"></label><label>Password<input id="cf-password" type="password" autocomplete="current-password"></label><p><button class="btn p" id="cf-login" style="width:100%">Sign in</button></p><div class="auth-links"><div class="auth-links-primary"><a href="#" id="cf-signup">Create staff account</a><a href="#" id="cf-forgot">Forgot password?</a></div></div><p style="margin:16px 0 0"><button class="btn" id="cf-change-clinic" style="width:100%">Change clinic</button></p><p style="margin:10px 0 0"><button class="btn" id="cf-master-mode" style="width:100%">Master login</button></p></div><div class="auth-trust">Your clinic data is isolated and protected</div></div></section></div>';
  }
  auth=function(){
    if(!ME&&AU.s==='up'&&!invitationVerified)return invitationScreen();
    /* Root URL always shows the standard ClinicFlow sign-in.
       Clinic membership is resolved from the authenticated profile at login;
       clinic invitations are requested only after Create Account. */
    return originalAuth();
  };
  const originalRender=render;
  render=function(){
    originalRender();
    if(!ME&&AU.s==='up'&&!invitationVerified){const code=$id('cf-invite-code'),verify=$id('cf-invite-verify'),scan=$id('cf-invite-scan'),back=$id('cf-invite-back');if(code)code.addEventListener('keydown',e=>{if(e.key==='Enter')acceptInvitation(code.value)});if(verify)verify.addEventListener('click',()=>acceptInvitation(code?.value));if(scan)scan.addEventListener('click',startQrScan);if(back)back.addEventListener('click',()=>{invitationVerified=false;AU={s:'in'};D={};render()});}
    if(ME&&ME.role!=='master'&&blockedSubscription){
      const ap=$id('app');
      if(ME.role!=='admin'){
        if(ap){ap.className='au';ap.innerHTML='<div class="auth-shell"><section class="auth-visual"><div class="auth-brand">'+mark(42)+'<span>ClinicFlow</span></div><div class="auth-copy"><span class="auth-kicker">CLINIC ACCESS</span><h2>Contact your<br><em>clinic administrator.</em></h2><p>Clinic access is temporarily unavailable. Please ask your clinic administrator to contact ShamSoft. Subscription plans can only be managed by ShamSoft Master.</p></div></section><section class="auth-panel"><div class="auth-mobile-brand">'+mark(32)+'<b>ClinicFlow</b></div><div class="ac"><div class="auth-heading"><h1>Access unavailable</h1><p>Your clinic administrator will help restore access.</p></div><div class="box auth-form"><button class="btn" data-cf-signout>Sign out</button></div></div></section></div>';}
        return;
      }
      if(ap){ap.className='au';ap.innerHTML='<div class="auth-shell"><section class="auth-visual"><div class="auth-brand">'+mark(42)+'<span>ClinicFlow</span></div><div class="auth-copy"><span class="auth-kicker">CLINIC SUBSCRIPTION</span><h2>Keep your clinic<br><em>running smoothly.</em></h2><p>Your clinic trial has ended or its subscription needs attention. Your clinic data remains safely stored.</p></div></section><section class="auth-panel"><div class="auth-mobile-brand">'+mark(32)+'<b>ClinicFlow</b></div><div class="ac"><div class="auth-heading"><h1>Choose a plan</h1><p>'+escCF(S.clinic||'Your clinic')+'</p></div><div class="box auth-form"><p class="mut">Free Forever and 14-day trial plans can only be activated by ShamSoft Master.</p><div class="pc"><div><b>Weekly</b><p class="mut">Weekly subscription · '+(blockedSubscription.amount?'Rs. '+escCF(blockedSubscription.amount):'Price set by Master')+'</p></div><button class="btn" data-cf-request-plan="weekly">Request Weekly</button></div><div class="pc"><div><b>Monthly</b><p class="mut">Monthly subscription · '+(blockedSubscription.amount?'Rs. '+escCF(blockedSubscription.amount):'Price set by Master')+'</p></div><button class="btn" data-cf-request-plan="monthly">Request Monthly</button></div><p class="mut">Weekly and Monthly requests remain pending until ShamSoft verifies payment and activates the plan. Contact your clinic administrator if you are not the clinic admin.</p><p><button class="btn" data-cf-signout>Sign out</button></p></div></div></div></section></div>';}
      return;
    }
    if(isRoot()&&!ME&&AU.s!=='master'){
      const code=$id('cf-join-code'),resolve=$id('cf-resolve-code');
      if(code)code.addEventListener('keydown',e=>{if(e.key==='Enter')resolveCode(code.value)});
      if(resolve)resolve.addEventListener('click',()=>resolveCode(code?.value));
      const role=$id('cf-role');if(role)role.addEventListener('change',()=>selectedRole=role.value);
      const login=$id('cf-login');if(login)login.addEventListener('click',async()=>{
        D.em=$id('cf-email')?.value?.trim()||'';D.pw=$id('cf-password')?.value||'';
        selectedRole=$id('cf-role')?.value||'doctor';
        if(!D.em||!D.pw)return toast('Enter your email and password.');
        await cin(selectedRole==='admin'?'admin':selectedRole==='pharmacy'?'pharmacy':'staff');
      });
      const signup=$id('cf-signup');if(signup)signup.addEventListener('click',e=>{e.preventDefault();invitationVerified=false;AU={s:'up',st:1};D={rl:'doctor'};render()});
      const forgot=$id('cf-forgot');if(forgot)forgot.addEventListener('click',e=>{e.preventDefault();AU={s:'fp',st:1};D={};render()});
      const change=$id('cf-change-clinic');if(change)change.addEventListener('click',()=>{selectedClinic='';selectedName='';try{localStorage.removeItem('cf_join_clinic')}catch(e){}AU={s:'in'};D={};render()});
      const master=$id('cf-master-mode');if(master)master.addEventListener('click',()=>{AU={s:'master'};D={};render()});
    }
  };
  if(isRoot()){
    try{
      const remembered=localStorage.getItem('cf_join_clinic');
      if(remembered&&!selectedClinic&&sb){
        sb.from('clinics').select('id,name,display_name,brand,logo_url,brand_color').eq('id',remembered).maybeSingle()
          .then(({data})=>{if(data&&!ME){setClinicBrand({clinic_id:data.id,clinic_name:data.display_name||data.name,...data});render()}});
      }
    }catch(e){}
  }
  const originalBoot=boot;
  boot=async function(uid,m){
    try{const {data:profile}=await sb.from('profiles').select('clinic,role').eq('id',uid).maybeSingle();if(profile){if(profile.role==='master'){switchStorageTenant('master');CL.clinic='';CLA='';selectedClinic='';selectedName='';try{localStorage.removeItem('cf_ac');localStorage.removeItem('cf_join_clinic')}catch(e){}}else switchStorageTenant(profile.clinic)}}catch(e){}
    await originalBoot(uid,m);
    if(ME&&ME.role!=='master'){
      selectedClinic=CL.clinic; selectedName=S.clinic;
      try{
        const {data,error}=await sb.from('clinic_subscriptions').select('*').eq('clinic',CL.clinic).maybeSingle();
        if(error)throw error;
        const now=Date.now();
        const active=!!data&&((data.plan==='trial'&&data.status==='trial'&&data.ends_at&&new Date(data.ends_at).getTime()>now)||(data.plan==='free_forever'&&data.status==='active')||(['weekly','monthly'].includes(data.plan)&&data.status==='active'&&(!data.ends_at||new Date(data.ends_at).getTime()>now)));
        blockedSubscription=active?null:(data||{plan:'trial',status:'expired',amount:null});
      }catch(e){console.warn('Subscription status could not be checked:',e);blockedSubscription={status:'unavailable',amount:null};}
      render();
    }
  };
  document.addEventListener('click',async e=>{
    const req=e.target.closest('[data-cf-request-plan]');
    if(req){if(ME?.role!=='admin')return toast('Only your clinic administrator can request a subscription plan.');const plan=req.getAttribute('data-cf-request-plan');if(!['weekly','monthly'].includes(plan))return toast('Only ShamSoft Master can activate Trial or Free Forever plans.');req.disabled=true;const {data,error}=await sb.rpc('request_clinic_subscription',{p_plan:plan});if(error){req.disabled=false;return toast('Subscription request failed: '+error.message)}if(plan==='free_forever'){blockedSubscription=null;toast('Free Forever plan activated.')}else{blockedSubscription={...(blockedSubscription||{}),status:'pending_payment',plan};toast('Request submitted. Master approval is required after payment verification.')}render();return}
    const out=e.target.closest('[data-cf-signout]');if(out){if(sb)await sb.auth.signOut();ME=null;blockedSubscription=null;try{localStorage.removeItem(SK)}catch(e){}AU={s:'in'};D={};render();return}
  });
  const oldClinicsBox=clinicsBox;
  clinicsBox=function(){
    const base=oldClinicsBox();
    setTimeout(loadSubscriptionRows,0);
    return base+'<div class="box"><h2>Clinic subscriptions</h2><p class="mut">Every new clinic receives a 14-day full-feature trial. Weekly and monthly plans can be activated after manual payment verification. Free Forever has no expiry.</p><div id="cf-subscriptions"><p class="mut">Loading subscriptions…</p></div></div>';
  };
  async function loadSubscriptionRows(){
    if(subLoading||!sb||ME?.role!=='master'||!$id('cf-subscriptions'))return;
    subLoading=true;
    try{
      const {data,error}=await sb.from('clinic_subscriptions').select('*').order('created_at');
      if(error)throw error;
      const byClinic=new Map((data||[]).map(x=>[x.clinic,x]));
      const host=$id('cf-subscriptions');if(!host)return;
      host.innerHTML=(CLIST||[]).map(c=>{
        const x=byClinic.get(c.id)||{plan:'trial',status:'trial',ends_at:null,amount:''};
        const end=x.plan==='trial'&&!x.trial_started_at?'Starts after first clinic admin is approved':x.ends_at?new Date(x.ends_at).toLocaleString():'No expiry';
        return '<div class="pc" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>'+escCF(c.display_name||c.name)+'</b><span class="bd '+(x.status==='active'?'ok':x.status==='suspended'?'no':'wn')+'">'+escCF(x.status)+'</span></div><div class="fm" style="margin-top:10px"><label>Plan<select data-cf-plan="'+escCF(c.id)+'"><option value="trial" '+(x.plan==='trial'?'selected':'')+'>14-day trial</option><option value="weekly" '+(x.plan==='weekly'?'selected':'')+'>Weekly</option><option value="monthly" '+(x.plan==='monthly'?'selected':'')+'>Monthly</option><option value="free_forever" '+(x.plan==='free_forever'?'selected':'')+'>Free Forever</option></select></label><label>Amount (PKR)<input type="number" min="0" step="1" data-cf-amount="'+escCF(c.id)+'" value="'+(x.amount??'')+'" placeholder="Set price later"></label><label>Status<select data-cf-status="'+escCF(c.id)+'"><option value="trial" '+(x.status==='trial'?'selected':'')+'>Trial</option><option value="pending_payment" '+(x.status==='pending_payment'?'selected':'')+'>Payment pending</option><option value="active" '+(x.status==='active'?'selected':'')+'>Active</option><option value="expired" '+(x.status==='expired'?'selected':'')+'>Expired</option><option value="suspended" '+(x.status==='suspended'?'selected':'')+'>Suspended</option></select></label></div><div class="mut" style="font-size:12px;margin:8px 0">Ends: '+escCF(end)+' · '+(x.plan==='free_forever'?'Permanent free access':'Plan controlled by Master')+'</div><button class="btn p" data-cf-save-sub="'+escCF(c.id)+'">Save subscription</button></div>';
      }).join('')||'<p class="empty">No clinics found.</p>';
    }catch(e){const host=$id('cf-subscriptions');if(host)host.innerHTML='<p class="mut">Subscription records could not be loaded: '+escCF(e.message)+'</p>'}
    finally{subLoading=false}
  }
  async function saveSubscription(id){
    if(ME?.role!=='master')return toast('Master access required.');
    const plan=document.querySelector('[data-cf-plan="'+CSS.escape(id)+'"]')?.value||'trial';
    const status=document.querySelector('[data-cf-status="'+CSS.escape(id)+'"]')?.value||'trial';
    const raw=document.querySelector('[data-cf-amount="'+CSS.escape(id)+'"]')?.value;
    const amount=raw===''?null:Number(raw);
    if(amount!==null&&(!Number.isFinite(amount)||amount<0))return toast('Enter a valid subscription amount.');
    let ends_at=null,starts_at=new Date().toISOString();
    if(plan==='trial')ends_at=new Date(Date.now()+14*86400000).toISOString();
    if(plan==='weekly')ends_at=new Date(Date.now()+7*86400000).toISOString();
    if(plan==='monthly'){const d=new Date();d.setMonth(d.getMonth()+1);ends_at=d.toISOString()}
    const finalStatus=plan==='free_forever'?'active':plan==='trial'?'trial':status;
    const {error}=await sb.from('clinic_subscriptions').upsert({clinic:id,plan,status:finalStatus,starts_at,ends_at,amount:plan==='free_forever'?0:amount,currency:'PKR',updated_at:new Date().toISOString()},{onConflict:'clinic'});
    if(error)return toast('Subscription could not be saved: '+error.message);
    toast('Subscription updated.');await loadSubscriptionRows();
  }
  let cfQrScriptPromise=null;
  function loadCfQrLibrary(){
    if(window.QRCode)return Promise.resolve();
    if(!cfQrScriptPromise)cfQrScriptPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('QR generator library could not be loaded'));document.head.appendChild(s)});
    return cfQrScriptPromise;
  }
  function cfLoadImage(src){
    return new Promise(resolve=>{if(!src)return resolve(null);const im=new Image();im.crossOrigin='anonymous';im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src=src});
  }
  async function showClinicQr(clinicId,name,url){
    let modal=$id('cf-qr-modal');
    if(!modal){
      modal=document.createElement('div');modal.id='cf-qr-modal';
      modal.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(8,24,38,.78);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto';
      modal.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="cf-qr-title" style="width:min(100%,520px);max-height:94vh;overflow:auto;background:#f5f8fa;color:#102a35;border-radius:18px;padding:16px;text-align:center;box-shadow:0 24px 80px rgba(0,0,0,.3)"><button type="button" id="cf-qr-close" aria-label="Close" style="float:right;border:0;background:#e7eef1;border-radius:50%;width:34px;height:34px;font-size:20px">×</button><h2 id="cf-qr-title" style="margin:8px 0 4px;font-size:20px">Clinic invitation poster</h2><p id="cf-qr-status" style="margin:0 0 12px;color:#607481;font-size:13px">A4 print-ready branded QR poster</p><img id="cf-qr-preview" alt="A4 ClinicFlow invitation poster preview" style="display:block;width:min(100%,330px);height:auto;margin:0 auto 12px;background:#fff;border-radius:5px;box-shadow:0 5px 22px rgba(16,42,53,.15)"><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn p" id="cf-qr-download" style="flex:1;min-width:140px">Download A4 PNG</button><button type="button" class="btn" id="cf-qr-copy" style="flex:1;min-width:140px">Copy invitation link</button></div><p id="cf-qr-link" style="font-size:11px;color:#607481;overflow-wrap:anywhere;margin:10px 0 0"></p></section>';
      document.body.appendChild(modal);
      modal.addEventListener('click',e=>{if(e.target===modal||e.target.id==='cf-qr-close')modal.remove()});
    }
    modal.style.display='flex';$id('cf-qr-status').textContent='Preparing branded A4 poster…';$id('cf-qr-link').textContent=url;$id('cf-qr-preview').removeAttribute('src');
    try{
      let clinic={name:name||'Clinic',display_name:name||'Clinic',brand:'ClinicFlow',logo_url:'',brand_color:'#087f8c'};
      if(sb&&clinicId){const q=await sb.from('clinics').select('name,display_name,brand,logo_url,brand_color').eq('id',clinicId).maybeSingle();if(q.data)clinic={...clinic,...q.data};}
      await loadCfQrLibrary();
      const qrHost=document.createElement('div');qrHost.style.cssText='position:fixed;left:-10000px;top:0;width:1200px;height:1200px';document.body.appendChild(qrHost);
      new QRCode(qrHost,{text:url,width:1200,height:1200,colorDark:'#102a35',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.H});
      await new Promise(resolve=>setTimeout(resolve,80));
      const qrCanvas=qrHost.querySelector('canvas');const qrImg=qrHost.querySelector('img');
      let qrSource=qrCanvas;
      if(!qrSource&&qrImg){qrSource=await cfLoadImage(qrImg.src);}
      if(!qrSource)throw new Error('QR image could not be generated');
      const W=2480,H=3508,poster=document.createElement('canvas');poster.width=W;poster.height=H;
      const ctx=poster.getContext('2d');
      ctx.fillStyle='#f4f8f9';ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#0c2633';ctx.fillRect(0,0,W,330);
      ctx.fillStyle='#d7ad62';ctx.fillRect(0,320,W,10);
      const clinicName=clinic.name||name||'Clinic';
      const appName=clinic.brand||'ClinicFlow';
      const accent=(clinic.brand_color&&/^#[0-9a-f]{3,8}$/i.test(clinic.brand_color))?clinic.brand_color:'#087f8c';
      ctx.textAlign='center';ctx.fillStyle='#ffffff';ctx.font='700 104px Arial';ctx.fillText(clinicName,W/2,155,W-240);
      ctx.fillStyle='#d7ad62';ctx.font='500 54px Arial';ctx.fillText(appName,W/2,245,W-260);
      ctx.fillStyle='#ffffff';ctx.font='500 34px Arial';ctx.fillText('CLINIC INVITATION',W/2,295);
      ctx.fillStyle='#ffffff';ctx.fillRect(250,465,1980,2200);
      ctx.strokeStyle='#dce7e9';ctx.lineWidth=5;ctx.strokeRect(250,465,1980,2200);
      const qrSize=1480,qrX=(W-qrSize)/2,qrY=720;
      ctx.fillStyle='#ffffff';ctx.fillRect(qrX-35,qrY-35,qrSize+70,qrSize+70);
      ctx.drawImage(qrSource,qrX,qrY,qrSize,qrSize);
      const logo=await cfLoadImage(clinic.logo_url);
      const center=W/2,cy=qrY+qrSize/2,box=260;
      ctx.fillStyle='#ffffff';ctx.beginPath();ctx.roundRect(center-box/2-24,cy-box/2-24,box+48,box+48,42);ctx.fill();
      ctx.strokeStyle='#e0e9eb';ctx.lineWidth=8;ctx.stroke();
      if(logo){const scale=Math.min(box/logo.width,box/logo.height);const iw=logo.width*scale,ih=logo.height*scale;ctx.save();ctx.beginPath();ctx.roundRect(center-iw/2,cy-ih/2,iw,ih,24);ctx.clip();ctx.drawImage(logo,center-iw/2,cy-ih/2,iw,ih);ctx.restore();}
      else{ctx.fillStyle=accent;ctx.beginPath();ctx.roundRect(center-box/2,cy-box/2,box,box,42);ctx.fill();ctx.strokeStyle='#ffffff';ctx.lineWidth=24;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(center,cy-70);ctx.lineTo(center,cy+70);ctx.moveTo(center-70,cy);ctx.lineTo(center+70,cy);ctx.stroke();}
      ctx.fillStyle='#0c2633';ctx.textAlign='center';ctx.font='700 88px Arial';ctx.fillText('SCAN TO JOIN THIS HOSPITAL',W/2,2440,W-300);
      ctx.fillStyle='#607481';ctx.font='500 42px Arial';ctx.fillText('Open your camera and scan the QR code to get started',W/2,2530,W-300);
      ctx.fillStyle=accent;ctx.fillRect(0,2860,W,648);
      ctx.fillStyle='#ffffff';ctx.font='700 86px Arial';ctx.fillText('ShamSoft',W/2,3015);
      ctx.font='500 48px Arial';ctx.fillText('WhatsApp: +92 309 6043029',W/2,3110);
      ctx.font='700 64px Arial';ctx.fillText('ClinicFlow',W/2,3240);
      ctx.fillStyle='#d7ad62';ctx.fillRect(730,3300,1020,7);
      ctx.fillStyle='#e4edef';ctx.font='400 32px Arial';ctx.fillText('ClinicFlow by ShamSoft',W/2,3380);
      qrHost.remove();
      const png=poster.toDataURL('image/png');$id('cf-qr-preview').src=png;
      $id('cf-qr-status').textContent='A4 portrait • 2480 × 3508 px • Print-ready PNG';
      $id('cf-qr-download').onclick=()=>{const a=document.createElement('a');a.href=png;a.download='ClinicFlow-'+clinicName.replace(/[^a-z0-9_-]+/gi,'-')+'-A4-QR.png';document.body.appendChild(a);a.click();a.remove()};
      $id('cf-qr-copy').onclick=()=>{navigator.clipboard?.writeText(url).then(()=>toast('Invitation link copied.')).catch(()=>prompt('Copy clinic invitation link',url))};
    }catch(err){$id('cf-qr-status').textContent='Poster could not be generated. Please check your connection and try again.';console.warn('Clinic QR poster error:',err)}
  }
  document.addEventListener('click',e=>{
    const qr=e.target.closest('[data-cf-show-qr]');if(qr){showClinicQr(qr.getAttribute('data-cf-show-qr'),qr.getAttribute('data-cf-name')||'Clinic',qr.getAttribute('data-cf-url')||clinicURL(qr.getAttribute('data-cf-show-qr')));return}
    const copy=e.target.closest('[data-cf-copy]');if(copy){e.preventDefault();const u=copy.getAttribute('data-cf-copy');navigator.clipboard?.writeText(u).then(()=>toast('Clinic invitation link copied.')).catch(()=>prompt('Copy clinic link',u));return}
    const save=e.target.closest('[data-cf-save-sub]');if(save){saveSubscription(save.getAttribute('data-cf-save-sub'));return}
  });
  async function handleClinicAppLink(raw){
    try{
      const u=new URL(raw);let id=(u.pathname.match(/^\/c\/([a-z0-9-]+)/i)||[])[1];
      if(!id&&u.protocol==='clinicflow:'&&u.hostname==='c')id=u.pathname.replace(/^\//,'').split('/')[0];
      if(!id||!sb)return;
      if(ME&&ME.role!=='master'&&ME.id&&CL.clinic&&CL.clinic!==id){history.replaceState({clinicflow:true,clinic:CL.clinic},'', '/c/'+encodeURIComponent(CL.clinic));toast('This account belongs to its registered clinic.');return}
      const {data,error}=await sb.rpc('resolve_clinic_code',{p_code:id});
      const row=Array.isArray(data)?data[0]:data;
      if(error||!row)return toast('This clinic invitation link is invalid or inactive. Ask your administrator for a fresh link.');
      setClinicBrand(row);
      AU={s:'in'};D={};render();
    }catch(e){console.warn('Clinic invitation link could not be opened:',e)}
  }
  if(Capacitor.isNativePlatform()){
    App.addListener('appUrlOpen',event=>handleClinicAppLink(event.url));
    App.getLaunchUrl().then(result=>{if(result?.url)handleClinicAppLink(result.url)}).catch(()=>{});
  }
  if(ROUTE){selectedClinic=ROUTE[1];try{localStorage.setItem('cf_join_clinic',selectedClinic)}catch(e){}}
  if(CL.clinic==='dr-s-clinic')CL.clinic='';
})();