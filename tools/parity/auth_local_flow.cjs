'use strict';
const assert=require('node:assert/strict'),A=require('../../shared/auth');
const origin=process.env.AUTH_TEST_URL,mail=process.env.AUTH_TEST_MAIL_URL;
let stage='local-guard';
async function run(){
 assert.equal(origin,'http://127.0.0.1:54421');assert.equal(mail,'http://127.0.0.1:54424');
 const key=process.env.AUTH_TEST_KEY,email=process.env.AUTH_TEST_EMAIL;
 assert.ok(/^auth-parity-[a-f0-9]+@example.invalid$/.test(email));
 const headers={apikey:key,'Content-Type':'application/json'};
 stage='shared-reset-request';
 assert.equal(await A.requestPasswordReset({origin,key,email,redirectTo:A.webRecoveryRedirect,request:fetch}),A.resetSentMessage);
 stage='disposable-email-delivery';
 let text='';
 for(let i=0;i<20;i++){
  const response=await fetch(mail+'/view/latest.txt?query='+encodeURIComponent('to:'+email));
  if(response.ok){text=await response.text();break;}
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 const links=(text.match(/https?:\/\/[^\s<>"']+/g)||[]).map(s=>s.replaceAll('&amp;','&'));
 const link=links.map(s=>{try{return new URL(s);}catch{return null;}}).find(u=>u?.origin===origin&&u.pathname==='/auth/v1/verify'&&u.searchParams.get('type')==='recovery');
 assert.ok(link,'Expected a recovery link in this fixture mailbox');
 stage='recovery-session';
 const verified=await fetch(link,{redirect:'manual'});assert.ok([302,303].includes(verified.status));
 const callback=new URL(verified.headers.get('location'));const params=new URLSearchParams(callback.hash.slice(1));
 assert.equal(params.get('type'),'recovery');assert.ok(params.get('access_token'));
 stage='web-password-update-contract';
 const changed=await fetch(origin+'/auth/v1/user',{method:'PUT',headers:{...headers,Authorization:'Bearer '+params.get('access_token')},body:JSON.stringify({password:process.env.AUTH_TEST_NEW_PASSWORD})});assert.equal(changed.status,200);
 stage='new-password-sign-in';
 const login=await fetch(origin+'/auth/v1/token?grant_type=password',{method:'POST',headers,body:JSON.stringify({email,password:process.env.AUTH_TEST_NEW_PASSWORD})});assert.equal(login.status,200);const session=await login.json();assert.equal(session.user.email,email);
 stage='old-password-refusal';
 const old=await fetch(origin+'/auth/v1/token?grant_type=password',{method:'POST',headers,body:JSON.stringify({email,password:process.env.AUTH_TEST_OLD_PASSWORD})});assert.equal(old.status,400);
 console.log('PASS real local shared reset request → fixture SMTP delivery → recovery session → web password update contract → new-password sign-in; old password rejected.');
}
run().catch(()=>{console.error('FAIL local password recovery at '+stage+'; raw Auth/mail responses withheld.');process.exitCode=1;});
