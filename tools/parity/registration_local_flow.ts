/** Real LOCAL Auth + SMTP + Postgres verification. No credentials or email contents are logged. */
import assert from 'node:assert/strict';
import {registerAccount,resendConfirmation,confirmationNotice} from '../../mobile/src/registration';
import {createLynxrClient,mobileTransport} from '../../mobile/src/client';
import {deleteCloudAccount} from '../../mobile/src/delete-account';

const origin=process.env.AUTH_TEST_URL!,mail=process.env.AUTH_TEST_MAIL_URL!;
let stage='local-guard';

function makeStorage(){
 const map=new Map<string,string>();
 return {
  map,
  adapter:{
   getItem:async(k:string)=>map.get(k)??null,
   setItem:async(k:string,v:string)=>{map.set(k,v);},
   removeItem:async(k:string)=>{map.delete(k);},
  },
 };
}

async function run(){
 assert.equal(origin,'http://127.0.0.1:54421');assert.equal(mail,'http://127.0.0.1:54424');
 const key=process.env.AUTH_TEST_KEY!,email=process.env.AUTH_TEST_EMAIL!,password=process.env.AUTH_TEST_OLD_PASSWORD!;
 const mode=process.argv.includes('--delete')?'delete':'register';
 assert.match(email,/^auth-parity-[a-f0-9]+@example.invalid$/);
 const request=mobileTransport(origin,fetch),headers={apikey:key,'Content-Type':'application/json'};

 if(mode==='delete'){
  stage='account-deletion-sign-in';
  const vault=makeStorage();
  const c=createLynxrClient(origin,key,vault.adapter,fetch,true);
  const res=await c.auth.signInWithPassword({email,password:process.env.AUTH_TEST_NEW_PASSWORD!});
  assert.equal(res.error,null);assert.ok(res.data.session?.user.id);
  const owner=res.data.session.user.id;
  stage='account-deletion-rpc';
  await deleteCloudAccount(c,owner);
  await c.auth.signOut({scope:'local'});
  stage='deleted-account-rejected';
  const after=await request(origin+'/auth/v1/token?grant_type=password',{method:'POST',headers,body:JSON.stringify({email,password:process.env.AUTH_TEST_NEW_PASSWORD!})});
  assert.equal(after.status,400);
  console.log('PASS real local self-service account deletion (delete_own_account RPC) + sign-out + post-deletion login rejection.');
  return;
 }

 stage='network-failure-sanitized';
 const offlineReq=mobileTransport(origin,async()=>{throw new TypeError('connect ECONNREFUSED 127.0.0.1');});
 await assert.rejects(
  registerAccount({origin,key,email,password,agreed:true,request:offlineReq,adopt:async()=>assert.fail('Must not adopt offline')}),
  (e:unknown)=>e instanceof Error&&/Couldn’t complete account creation/.test(e.message)&&!/ECONNREFUSED/.test(e.message)
 );

 stage='native-registration';
 assert.equal(await registerAccount({origin,key,email,password,agreed:true,request,adopt:async()=>assert.fail('Expected confirmation')}),'confirm');

 stage='unconfirmed-sign-in-rejected';
 const login=(pw=password)=>request(origin+'/auth/v1/token?grant_type=password',{method:'POST',headers,body:JSON.stringify({email,password:pw})});
 const before=await login();assert.equal(before.status,400);assert.equal((await before.json()).error_code,'email_not_confirmed');

 await new Promise(r=>setTimeout(r,1100));
 stage='duplicate-unconfirmed-indistinguishable';
 assert.equal(await registerAccount({origin,key,email,password,agreed:true,request,adopt:async()=>assert.fail('Expected confirmation decoy')}),'confirm');

 await new Promise(r=>setTimeout(r,1100));
 stage='resend-confirmation';
 assert.equal(await resendConfirmation({origin,key,email,request}),confirmationNotice);

 stage='confirmation-email';
 let text='';
 for(let i=0;i<25;i++){
  const r=await fetch(mail+'/view/latest.txt?query='+encodeURIComponent('to:'+email));
  if(r.ok){
   const candidate=await r.text();
   if(candidate.includes('type=signup')){text=candidate;break;}
  }
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 const links=(text.match(/https?:\/\/[^\s<>"']+/g)||[]).map(s=>{try{return new URL(s.replaceAll('&amp;','&'));}catch{return null;}});
 const link=links.find(u=>u?.origin===origin&&u.pathname==='/auth/v1/verify'&&u.searchParams.get('type')==='signup');
 assert.ok(link,'Expected signup confirmation link delivered to local SMTP mailbox');

 stage='expired-or-bogus-confirmation-rejected';
 const bogus=new URL(link);bogus.searchParams.set('token','expired_invalid_token_fixture');
 const bogusRes=await fetch(bogus,{redirect:'manual'});
 if([302,303].includes(bogusRes.status)){
  const loc=new URL(bogusRes.headers.get('location')!);
  assert.ok(loc.hash.includes('error='),'Bogus confirmation link must fail');
  assert.equal(new URLSearchParams(loc.hash.slice(1)).get('access_token'),null);
 } else {
  assert.ok(bogusRes.status>=400,'Bogus confirmation link must return 4xx or error redirect');
 }

 stage='email-verification';
 const verified=await fetch(link,{redirect:'manual'});assert.ok([302,303].includes(verified.status));
 const landing=new URL(verified.headers.get('location')!);assert.equal(landing.origin,'https://lynxr.io');assert.equal(landing.pathname,'/');
 assert.ok(new URLSearchParams(landing.hash.slice(1)).get('access_token'));

 stage='consumed-confirmation-link-rejected';
 const reused=await fetch(link,{redirect:'manual'});
 if([302,303].includes(reused.status)){
  const loc=new URL(reused.headers.get('location')!);
  assert.ok(loc.hash.includes('error='),'Reused confirmation link must fail');
  assert.equal(new URLSearchParams(loc.hash.slice(1)).get('access_token'),null);
 } else {
  assert.ok(reused.status>=400,'Reused confirmation link must return error');
 }

 await new Promise(r=>setTimeout(r,1100));
 stage='duplicate-confirmed-indistinguishable';
 assert.equal(await registerAccount({origin,key,email,password:'different-password-ignored',agreed:true,request,adopt:async()=>assert.fail('Must not auto-login duplicate confirmed email')}),'confirm');

 stage='invalid-credentials-rejected';
 const bad=await login('wrong-password-fixture');
 assert.equal(bad.status,400);assert.equal((await bad.json()).error_code,'invalid_credentials');

 stage='confirmed-sign-in-and-session-persistence';
 const vault=makeStorage();
 const client1=createLynxrClient(origin,key,vault.adapter,fetch,true);
 const signedIn=await client1.auth.signInWithPassword({email,password});
 assert.equal(signedIn.error,null);
 assert.equal(signedIn.data.user?.email,email);
 assert.equal(signedIn.data.user?.user_metadata?.consent?.privacy,'2026-12-08');
 assert.equal(signedIn.data.user?.user_metadata?.consent?.terms,'2026-11-20');
 assert.ok(vault.map.size>=1,'Session must persist into secure storage');

 const client2=createLynxrClient(origin,key,vault.adapter,fetch,true);
 const restored=await client2.auth.getSession();
 assert.equal(restored.error,null);
 assert.equal(restored.data.session?.user.id,signedIn.data.user?.id);

 stage='local-sign-out-clears-session';
 const out=await client2.auth.signOut({scope:'local'});
 assert.equal(out.error,null);
 const afterOut=await client2.auth.getSession();
 assert.equal(afterOut.data.session,null);
 const client3=createLynxrClient(origin,key,vault.adapter,fetch,true);
 assert.equal((await client3.auth.getSession()).data.session,null);

 console.log('PASS real local native registration → unconfirmed rejection → duplicate/resend → SMTP confirmation → expired/reused link rejection → invalid credentials → persisted login & logout.');
}

run().catch(()=>{console.error('FAIL local registration at '+stage+'; raw Auth/mail responses withheld.');process.exitCode=1;});
