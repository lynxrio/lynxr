// Offline protocol/route fixtures only. No Meta account, credentials or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, createHash} from 'node:crypto';
import {readMetaPrivacyEvent, metaSubjectHash, MetaPrivacyFailure} from './_shared/meta-privacy.ts';
const KEY = new TextEncoder().encode('0123456789abcdef0123456789abcdef');
const ENV = {SUPABASE_URL:'https://sb.test',SUPABASE_SERVICE_ROLE_KEY:'SERVICE_FIXTURE',IG_APP_ID:'123456789010000',IG_APP_SECRET:'META_SECRET_FIXTURE',INSIGHTS_TOKEN_KEY:Buffer.from(KEY).toString('base64')};
let handler, calls = [], failure = false, receipt = null;
globalThis.Deno = {env:{get:k=>ENV[k]},serve:h=>{handler=h;}};
const sha = text=>createHash('sha256').update(text).digest('hex');
const signed = (patch={},secret=ENV.IG_APP_SECRET) => {
  const payload = Buffer.from(JSON.stringify({algorithm:'HMAC-SHA256',issued_at:Math.floor(Date.now()/1000),user_id:'17841400000000001',...patch})).toString('base64url');
  return createHmac('sha256',secret).update(payload).digest('base64url')+'.'+payload;
};
const request = (path, value=signed(), extra={})=>new Request('https://untrusted-host.test/functions/v1/insights-connect'+path,{
  method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({signed_request:value}),...extra});
globalThis.fetch=async(url,init)=>{
  assert.match(String(url),/^https:\/\/sb\.test\/rest\/v1\/rpc\/(complete_meta_deletion|record_meta_disconnect|meta_deletion_status)$/);
  const body=JSON.parse(init.body); calls.push({url:String(url),body});
  if(failure)return Response.json({diagnostic:'MUST_NOT_ESCAPE'}, {status:503});
  if(String(url).endsWith('/record_meta_disconnect'))return Response.json(0);
  if(String(url).endsWith('/complete_meta_deletion')){
    receipt??={status:'completed',completedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString()};
    return Response.json(receipt);
  }
  return Response.json(receipt);
};
await import('./insights-connect/index.ts');
const reset=()=>{calls=[];failure=false;receipt=null;};

test('verified event projects only app-scoped identity, timestamps and digests',async()=>{
  const raw=signed({oauth_token:'UNNEEDED_FIXTURE'});
  const event=await readMetaPrivacyEvent(request('/ig-delete',raw),ENV.IG_APP_ID,ENV.IG_APP_SECRET,KEY);
  assert.deepEqual(Object.keys(event).sort(),['appScopedId','before','codeHash','confirmationCode','requestHash','subjectHash']);
  assert.equal(event.appScopedId,'17841400000000001');
  assert.equal(event.codeHash,sha(event.confirmationCode)); assert.equal(event.requestHash,sha(raw));
  assert.match(event.confirmationCode,/^[0-9a-f]{64}$/); assert.doesNotMatch(JSON.stringify(event),/UNNEEDED_FIXTURE/);
  const again=await readMetaPrivacyEvent(request('/ig-delete',raw),ENV.IG_APP_ID,ENV.IG_APP_SECRET,KEY);
  assert.deepEqual(event,again);
  assert.notEqual(event.subjectHash,await metaSubjectHash('123456789010001',event.appScopedId,KEY));
});
test('signature, timestamp, lossless identity and exact envelope are required',async()=>{
  for(const value of [signed({},'WRONG_FIXTURE'),signed({algorithm:'none'}),signed({user_id:9007199254740992}),signed({issued_at:undefined}),signed({issued_at:Date.now()}),signed({user_id:'x'}),signed()+'.extra','bad','x'.repeat(40000)]){
    await assert.rejects(()=>readMetaPrivacyEvent(request('/ig-delete',value),ENV.IG_APP_ID,ENV.IG_APP_SECRET,KEY),e=>e instanceof MetaPrivacyFailure&&e.kind==='invalid');
  }
  for(const body of [new URLSearchParams([['signed_request',signed()],['signed_request',signed()]]),'not-form']){
    await assert.rejects(()=>readMetaPrivacyEvent(request('/ig-delete','',{body}),ENV.IG_APP_ID,ENV.IG_APP_SECRET,KEY),{kind:'invalid'});
  }
  await assert.rejects(()=>readMetaPrivacyEvent(request('/ig-delete'),ENV.IG_APP_ID,'',KEY),{kind:'configuration'});
  await assert.rejects(()=>readMetaPrivacyEvent(request('/ig-delete'),ENV.IG_APP_ID,ENV.IG_APP_SECRET,null),{kind:'configuration'});
});
test('deletion acknowledgement uses project HTTPS URL and sends only hashes to storage',async()=>{
  reset();const raw=signed(); const r=await handler(request('/ig-delete',raw));const body=await r.json();
  assert.equal(r.status,200);assert.deepEqual(Object.keys(body).sort(),['confirmation_code','url']);
  assert.equal(new URL(body.url).origin,'https://sb.test');assert.equal(new URL(body.url).searchParams.get('code'),body.confirmation_code);
  assert.equal(calls[0].body.p_code,sha(body.confirmation_code));
  for(const value of [raw,body.confirmation_code,ENV.IG_APP_SECRET,ENV.INSIGHTS_TOKEN_KEY])assert.ok(!JSON.stringify(calls).includes(value));
  assert.equal(calls[0].body.p_user,'17841400000000001'); // Input only to atomic deletion; SQL never stores it in receipts.
  assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.headers.get('access-control-allow-origin'),null);
  const again=await handler(request('/ig-delete',raw));assert.deepEqual(await again.json(),body);
});
test('invalid request or unavailable database never receives a confirmation code',async()=>{
  reset();let r=await handler(request('/ig-delete','bad'));assert.equal(r.status,400);assert.equal(calls.length,0);
  failure=true;r=await handler(request('/ig-delete'));assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'unavailable'});
  assert.equal((await handler(new Request('https://fn.test/ig-delete'))).status,405);
  const old=ENV.INSIGHTS_TOKEN_KEY;delete ENV.INSIGHTS_TOKEN_KEY;
  try { assert.equal((await handler(request('/ig-delete'))).status,503); } finally {ENV.INSIGHTS_TOKEN_KEY=old;}
});
test('deauthorization shares subject lifecycle without generating a deletion receipt',async()=>{
  reset();const r=await handler(request('/ig-deauth'));assert.equal(r.status,200);assert.deepEqual(await r.json(),{});
  assert.match(calls[0].url,/record_meta_disconnect$/);assert.deepEqual(Object.keys(calls[0].body).sort(),['p_before','p_subject','p_user']);
});
test('human-readable status is capability scoped, no-store and contains no identity or assets',async()=>{
  reset();const ack=await (await handler(request('/ig-delete'))).json();
  const r=await handler(new Request(ack.url));const html=await r.text();
  assert.equal(r.status,200);assert.match(html,/Instagram connection data deleted/);assert.match(html,/does not delete your separate Lynxr account/);
  assert.match(html,/explicitly started after this request/);assert.match(r.headers.get('content-type'),/text\/html/);
  assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.match(r.headers.get('content-security-policy'),/default-src 'none'/);
  for(const value of [ack.confirmation_code,'17841400000000001',ENV.IG_APP_SECRET,'<script','<img','<iframe'])assert.ok(!html.includes(value));
  assert.equal(calls.at(-1).body.p_code,sha(ack.confirmation_code));
});
test('invalid and expired receipts share a generic status; malformed backend data is unavailable',async()=>{
  reset();const base='https://fn.test/ig-deletion-status';
  for(const query of ['', '?code=bad','?code='+('a'.repeat(64))+'&code='+('b'.repeat(64))])assert.equal((await handler(new Request(base+query))).status,404);
  assert.equal(calls.length,0);
  const good=base+'?code='+('a'.repeat(64));assert.equal((await handler(new Request(good))).status,404);
  receipt={status:'completed',completedAt:'<script>',expiresAt:'far away'};assert.equal((await handler(new Request(good))).status,503);
  receipt={status:'completed',completedAt:new Date().toISOString(),expiresAt:new Date(Date.now()-1000).toISOString()};assert.equal((await handler(new Request(good))).status,503);
  failure=true;const r=await handler(new Request(good));assert.equal(r.status,503);assert.ok(!(await r.text()).includes('MUST_NOT_ESCAPE'));
});
