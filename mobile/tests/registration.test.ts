import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerAccount,resendConfirmation,confirmationNotice,registrationPolicy,verifySignupCode} from '../src/registration';
import {mobileTransport} from '../src/client';
const origin='https://auth-fixture.invalid';
const common={origin,key:'sb_publishable_fixture',email:' owner@example.invalid ',password:'synthetic-password',agreed:true,adopt:async()=>{throw Error('No session expected');}};
test('registration sends the existing web contract through guarded transport and waits for confirmation',async()=>{
 let calls=0;
 const request=mobileTransport(origin,async(input,init)=>{
  const u=new URL(String(input));assert.equal(u.pathname,'/auth/v1/signup');assert.equal(u.searchParams.get('redirect_to'),'https://lynxr.io/');
  const b=JSON.parse(init!.body as string);assert.equal(b.email,'owner@example.invalid');assert.equal(b.password,common.password);
  assert.deepEqual({...b.data.consent,at:''},{...registrationPolicy,at:'',via:'password'});assert.ok(Date.parse(b.data.consent.at));
  assert.equal(b.code_challenge,undefined);calls++;return Response.json({id:'synthetic',identities:[]});
 });
 assert.equal(await registerAccount({...common,request}),'confirm');assert.equal(calls,1);
});
test('no network request without valid email, password and deliberate agreement',async()=>{
 const request:typeof fetch=async()=>{assert.fail('Must not send');};
 for(const change of [{email:'bad'},{password:'short'},{agreed:false}])await assert.rejects(registerAccount({...common,...change,request}));
});
test('new and existing account confirmation responses remain indistinguishable',async()=>{
 for(const identities of [[],[{id:'fixture'}]])assert.equal(await registerAccount({...common,request:async()=>Response.json({id:'fixture',identities})}),'confirm');
 assert.match(confirmationNotice,/already have an account/);
});
test('immediate session uses secure SDK adoption; failed persistence never claims sign-in',async()=>{
 const tokens={access_token:'synthetic-access',refresh_token:'synthetic-refresh'};
 let calls=0;const request:typeof fetch=async()=>Response.json(tokens);
 assert.equal(await registerAccount({...common,request,adopt:async value=>{assert.deepEqual(value,tokens);calls++;}}),'signed-in');assert.equal(calls,1);
 await assert.rejects(registerAccount({...common,request}),/couldn’t save your session/);
});
test('resend uses signup type only and sanitizes mailer, rate and unexpected service failures',async()=>{
 const request=mobileTransport(origin,async(input,init)=>{assert.equal(new URL(String(input)).pathname,'/auth/v1/resend');assert.deepEqual(JSON.parse(init!.body as string),{type:'signup',email:'owner@example.invalid'});return Response.json({});});
 assert.equal(await resendConfirmation({...common,request}),confirmationNotice);
 for(const [status,code,msg,expected] of [[429,'over_email_send_rate_limit','private-detail',/Wait a minute/],[500,'unexpected_failure','Error sending confirmation email private-detail',/couldn’t send/],[500,'private-detail','private-detail',/Couldn’t complete/]] as const){
  await assert.rejects(registerAccount({...common,request:async()=>Response.json({error_code:code,msg},{status})}),e=>e instanceof Error&&expected.test(e.message)&&!e.message.includes('private-detail'));
 }
});
test('registration transport rejects foreign redirects, admin metadata and non-signup resends',async()=>{
 let calls=0;const request=mobileTransport(origin,async()=>{calls++;return Response.json({});});
 const valid={email:'owner@example.invalid',password:common.password,data:{consent:{...registrationPolicy,at:new Date().toISOString(),via:'password'}}};
 for(const [url,body] of [
  [origin+'/auth/v1/signup?redirect_to=https://foreign.invalid/',valid],
  [origin+'/auth/v1/signup?redirect_to=https://lynxr.io/&redirect_to=https://lynxr.io/',valid],
  [origin+'/auth/v1/signup?redirect_to=https://lynxr.io/',{...valid,data:{role:'admin'}}],
  [origin+'/auth/v1/resend?redirect_to=https://lynxr.io/',{email:valid.email,type:'recovery'}],
  ['https://foreign.invalid/auth/v1/signup?redirect_to=https://lynxr.io/',valid],
 ] as const)await assert.rejects(request(url,{method:'POST',body:JSON.stringify(body)}));assert.equal(calls,0);
});
test('network errors and malformed responses sanitize cleanly without leaking details',async()=>{
 const offline=mobileTransport(origin,async()=>{throw new TypeError('connect ECONNREFUSED private-host');});
 await assert.rejects(registerAccount({...common,request:offline}),e=>e instanceof Error&&/Couldn’t complete account creation/.test(e.message)&&!e.message.includes('private-host'));
 await assert.rejects(resendConfirmation({...common,request:offline}),e=>e instanceof Error&&/Couldn’t complete account creation/.test(e.message)&&!e.message.includes('private-host'));
 const badJson=mobileTransport(origin,async()=>new Response('<html>502 Bad Gateway</html>',{status:502}));
 await assert.rejects(registerAccount({...common,request:badJson}),e=>e instanceof Error&&/Couldn’t complete account creation/.test(e.message));
});
test('native acknowledgement versions are real dates and never older than the web copy beside them',()=>{
 // The live site is published from main, so its dates can be ahead of the creator.js on an app branch, never behind it.
 const web=readFileSync('../creator.js','utf8');
 for(const [name,app] of [['PRIVACY_VERSION',registrationPolicy.privacy],['TERMS_VERSION',registrationPolicy.terms]] as const){
  const there=web.match(new RegExp('const '+name+' = "(\\d{4}-\\d{2}-\\d{2})"'))?.[1];
  assert.ok(there,name);assert.match(app,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(app).toISOString().slice(0,10),app);assert.ok(app>=there,name+' is behind the site');
 }
});
test('verifySignupCode checks 6-digit OTP via guarded /auth/v1/verify and rejects invalid payloads',async()=>{
 const tokens={access_token:'synthetic-access',refresh_token:'synthetic-refresh'};
 let calls=0;
 const request=mobileTransport(origin,async(input,init)=>{
  const u=new URL(String(input));assert.equal(u.pathname,'/auth/v1/verify');assert.equal(u.search,'');
  assert.deepEqual(JSON.parse(init!.body as string),{type:'signup',email:'owner@example.invalid',token:'123456'});
  calls++;return Response.json(tokens);
 });
 let adopted:unknown=null;
 assert.equal(await verifySignupCode({...common,code:'123456',request,adopt:async t=>{adopted=t;}}),'signed-in');
 assert.deepEqual(adopted,tokens);assert.equal(calls,1);
 await assert.rejects(verifySignupCode({...common,code:'123',request}),/6-digit/);
 for(const bad of [{type:'recovery',email:'owner@example.invalid',token:'123456'},{type:'signup',email:'owner@example.invalid',token:'abcdef'},{type:'signup',email:'owner@example.invalid',token:'12345'}]){
  await assert.rejects(request(origin+'/auth/v1/verify',{method:'POST',body:JSON.stringify(bad)}));
 }
 assert.equal(calls,1);
});
