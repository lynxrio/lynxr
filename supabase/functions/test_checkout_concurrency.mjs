// Stateful Edge transport contracts only. No Stripe/Supabase network calls.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const UID='11111111-1111-4111-8111-111111111111',ATTEMPT='22222222-2222-4222-8222-222222222222';
let handler,slot,receipt,failRecord,failStore,network,enabled,postCalls,getCalls,requests,emptyVoid;
const env={SUPABASE_URL:'https://sb.test',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-key',STRIPE_SECRET_KEY:'fixture-stripe-key'};
globalThis.Deno={env:{get:k=>k==='LYNXR_DURABLE_CHECKOUT_ENABLED'?enabled?'1':'0':env[k]},serve:fn=>{handler=fn;}};
const response=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
function reset(){slot=null;receipt=null;failRecord=false;failStore=false;network=null;enabled=true;postCalls=0;getCalls=0;requests=[];emptyVoid=false;}
function session(overrides={}){return {id:'cs_test_fixture',mode:'subscription',status:'open',expires_at:1900000000,subscription:null,url:'https://checkout.stripe.com/c/pay/cs_test_fixture',client_reference_id:UID,metadata:{creator_id:UID,checkout_attempt_id:ATTEMPT},...overrides};}
globalThis.fetch=async(url,init={})=>{
  const u=String(url),body=init.body?JSON.parse(String(init.body).startsWith('{')?init.body:'null'):null;
  requests.push({url:u,method:init.method??'GET',headers:init.headers,body:body??String(init.body??'')});
  if(u.endsWith('/auth/v1/user'))return response({id:UID,email:'synthetic@example.invalid'});
  if(u.includes('/lynxr_billing?'))return response([]);
  if(u.endsWith('/rpc/begin_checkout_attempt')){
    if(failStore)return new Response('{}',{status:503});
    if(slot)return response(slot.sessionId?{...slot,result:'resume',canResume:slot.plan===body.p_plan}:{...slot,result:'checkout_pending'});
    slot={result:'created',attemptId:ATTEMPT,priceId:'price_fixture',plan:body.p_plan,customerId:null,state:'initializing'};
    return response(slot);
  }
  if(u.endsWith('/rpc/record_checkout_session')){
    if(failRecord)return new Response('{}',{status:503});
    assert.equal(body.p_creator,UID);assert.equal(body.p_attempt,ATTEMPT);
    slot={...slot,sessionId:body.p_session,state:body.p_state};return emptyVoid?new Response(null,{status:204}):response(null);
  }
  if(u.endsWith('/rpc/mark_checkout_uncertain')){
    slot={...slot,state:'unknown',sessionId:body.p_session??slot.sessionId};return response(null);
  }
  if(u==='https://api.stripe.com/v1/checkout/sessions'){
    postCalls++;
    assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(init.headers['Idempotency-Key'],ATTEMPT);
    const form=new URLSearchParams(init.body);assert.equal(form.get('metadata[checkout_attempt_id]'),ATTEMPT);assert.equal(form.get('subscription_data[metadata][checkout_attempt_id]'),ATTEMPT);
    receipt=session();return network?await network(init):response(receipt);
  }
  if(u==='https://api.stripe.com/v1/checkout/sessions/cs_test_fixture'){
    getCalls++;assert.equal(init.method??'GET','GET');assert.equal(init.redirect,'error');return response(receipt);
  }
  if(u.includes('billing_portal/sessions'))return response({url:'https://billing.stripe.com/p/fixture'});
  throw Error('Unexpected fixture endpoint');
};
await import('./billing-checkout/index.ts');
const post=(plan='pro')=>handler(new Request('https://fn.test/',{method:'POST',headers:{Authorization:'Bearer fixture-owner',Origin:'https://lynxr.io','Content-Type':'application/json'},body:JSON.stringify({plan})}));

test('parallel different-plan first requests reserve exactly one provider POST',async()=>{
  reset();let release;network=()=>new Promise(r=>{release=r;});
  const first=post();while(!release)await new Promise(setImmediate);
  const second=await post('max');assert.equal(second.status,409);assert.equal((await second.json()).error,'checkout_pending');assert.equal(postCalls,1);
  release(response(receipt));assert.equal((await first).status,200);assert.equal(slot.state,'open');
});
test('a known open receipt resumes with GET and does not create a second checkout',async()=>{
  reset();assert.equal((await post()).status,200);assert.equal((await post()).status,200);assert.equal(postCalls,1);assert.equal(getCalls,1);
});
test('a real PostgREST-style empty void response remains a successful durable checkpoint',async()=>{
  reset();emptyVoid=true;assert.equal((await post()).status,200);assert.equal(slot.state,'open');assert.equal(postCalls,1);
});
test('lost init response blocks another purchase even when the requested plan changes',async()=>{
  reset();network=async()=>{throw Error('provider URL and secret must not escape');};
  assert.equal((await post()).status,502);assert.equal(slot.state,'unknown');
  const next=await post('max');assert.equal(next.status,409);assert.equal((await next.json()).error,'checkout_pending');assert.equal(postCalls,1);assert.equal(getCalls,0);
});
test('known receipt survives failed persistence and can be reconciled without another POST',async()=>{
  reset();failRecord=true;assert.equal((await post()).status,502);assert.equal(slot.sessionId,'cs_test_fixture');assert.equal(slot.state,'unknown');
  failRecord=false;assert.equal((await post()).status,200);assert.equal(postCalls,1);assert.equal(getCalls,1);
});
test('missing flag or database RPC fails closed before any provider request',async()=>{
  reset();enabled=false;assert.equal((await post()).status,503);assert.equal(postCalls,0);
  enabled=true;failStore=true;assert.equal((await post()).status,500);assert.equal(postCalls,0);
});
test('foreign owner, attempt or session receipt never returns a payment URL',async()=>{
  for(const overrides of [{client_reference_id:'foreign-owner'},{metadata:{creator_id:UID,checkout_attempt_id:'foreign-attempt'}},{metadata:{creator_id:'foreign-owner',checkout_attempt_id:ATTEMPT}}]){
    reset();network=async()=>response(session(overrides));const result=await post();assert.equal(result.status,502);assert.equal((await result.json()).error,'checkout_failed');
  }
  reset();await post();receipt={...receipt,id:'cs_test_other'};const result=await post();assert.equal(result.status,500);assert.equal(getCalls,1);assert.equal(postCalls,1);
});
test('provider expiry and completion are recorded but never represented as a new purchase',async()=>{
  for(const status of ['expired','complete']){
    reset();await post();receipt={...receipt,status,url:null,subscription:status==='complete'?'sub_fixtureA':null};
    const result=await post();assert.equal(result.status,409);assert.equal((await result.json()).error,status==='expired'?'checkout_expired':'checkout_pending');assert.equal(slot.state,status);assert.equal(postCalls,1);
  }
});
test('changing plan on an open session checks status without returning the wrong purchase',async()=>{
  reset();await post();const result=await post('max');assert.equal(result.status,409);assert.equal((await result.json()).error,'checkout_pending');assert.equal(postCalls,1);assert.equal(getCalls,1);
});
test('unapproved checkout URLs and malformed receipts stay uncertain and sanitized',async()=>{
  for(const overrides of [{url:'https://checkout.stripe.com.evil.invalid/c/pay/x'},{url:'https://user:secret@checkout.stripe.com/c/pay/x'},{expires_at:Infinity},{subscription:'sub_bad/other'}]){
    reset();network=async()=>response(session(overrides));const result=await post();assert.equal(result.status,502);assert.deepEqual(await result.json(),{error:'checkout_failed'});
    assert.equal(slot.state,'unknown');
  }
});
test('RPC writes contain only reconciliation identifiers, not email, URLs or raw payment payloads',async()=>{
  reset();await post();const writes=requests.filter(r=>r.url.includes('/rpc/'));
  assert.doesNotMatch(JSON.stringify(writes.map(r=>r.body)),/synthetic@|checkout\.stripe|fixture-stripe-key|fixture-service-key|customer_email|url/);
  const reserved=writes.find(r=>r.url.endsWith('/begin_checkout_attempt')).body;assert.deepEqual(reserved,{p_creator:UID,p_plan:'pro'});
});
