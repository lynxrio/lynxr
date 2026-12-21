// No network: every account, token, timestamp and provider response is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {instagramLogin,InstagramFailure} from './_shared/instagram-login.ts';
const config={appId:'123456789010000',appSecret:'SYNTHETIC_APP_SECRET',redirectUri:'https://fixture.example/ig'};
const state='S'.repeat(43), now=1800000000000, id='17841400000000001';
const short={data:[{access_token:'SYNTHETIC_SHORT',user_id:id,permissions:'instagram_business_basic,instagram_business_manage_insights'}]};
const long={access_token:'SYNTHETIC_LONG',token_type:'bearer',expires_in:4321};
const me={id,username:'fixture.creator',user_id:'99999999999999999'};
function fixture(overrides={}){
 const calls=[];
 const api=instagramLogin(config,async(url,init)=>{
  calls.push({url:new URL(url),init});
  const key=new URL(url).pathname.includes('refresh_access_token')?'refresh':new URL(url).pathname.endsWith('/me')?'me':new URL(url).hostname==='api.instagram.com'?'short':'long';
  let value=Object.hasOwn(overrides,key)?overrides[key]:({short,long,me,refresh:long})[key];
  if(typeof value==='function')value=await value(url,init);
  if(value instanceof Response)return value;
  return new Response(JSON.stringify(value),{status:200});
 },()=>now);
 return {api,calls};
}
const refuses=(kind,uncertain)=>e=>e instanceof InstagramFailure&&e.kind===kind&&(uncertain===undefined||e.uncertain===uncertain)&&!e.message.includes(config.appSecret)&&!e.message.includes('SYNTHETIC_LONG');

test('configuration and official authorization URL keep exact callback, narrow read scopes and secret server-side',()=>{
 const {api,calls}=fixture(),url=new URL(api.authorizationUrl(state));
 assert.equal(url.origin,'https://www.instagram.com');assert.equal(url.pathname,'/oauth/authorize');
 assert.equal(url.searchParams.get('redirect_uri'),config.redirectUri);assert.equal(url.searchParams.get('state'),state);
 assert.equal(url.searchParams.get('scope'),'instagram_business_basic,instagram_business_manage_insights');
 assert.ok(!url.href.includes(config.appSecret));assert.equal(calls.length,0);
 for(const patch of [{appId:'not-an-id'},{appSecret:''},{redirectUri:'http://fixture.example/ig'},{redirectUri:'https://user:pass@fixture.example/ig'},{redirectUri:'https://fixture.example/ig?code=private'}])assert.throws(()=>instagramLogin({...config,...patch}),refuses('configuration'));
});
test('documented exchanges validate app-scoped identity and actual returned expiry without storing short tokens',async()=>{
 const {api,calls}=fixture(),grant=await api.exchange('SYNTHETIC_CODE','fixture.creator');
 assert.deepEqual(grant,{accessToken:long.access_token,appScopedId:id,scopes:['instagram_business_basic','instagram_business_manage_insights'],expiresAt:new Date(now+4321000).toISOString()});
 assert.equal(calls.length,3);const body=new URLSearchParams(calls[0].init.body);
 assert.equal(body.get('redirect_uri'),config.redirectUri);assert.equal(body.get('client_secret'),config.appSecret);assert.equal(body.get('code'),'SYNTHETIC_CODE');
 assert.equal(calls[2].url.searchParams.get('fields'),'id,username');
 for(const {init} of calls){assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.ok(init.signal instanceof AbortSignal);}
 // The professional-account user_id differs intentionally; it is not the app-scoped ID.
 assert.notEqual(grant.appScopedId,me.user_id);
});
test('supported single-object and one-row envelopes retain a lossless provider identifier',async()=>{
 const one={...short.data[0],user_id:1234,permissions:short.data[0].permissions.split(',')};
 assert.equal((await fixture({short:one,me:{data:[{id:1234,username:'FIXTURE.CREATOR'}]}}).api.exchange('code','fixture.creator')).appScopedId,'1234');
 for(const value of [9007199254740992,true,'',{},'not-an-id'])await assert.rejects(fixture({short:{...one,user_id:value}}).api.exchange('code','fixture.creator'),refuses('identity'));
});
test('unknown or mismatched usernames and app-scoped IDs cannot establish a connection',async()=>{
 for(const value of [{id},{id,username:123},{id,username:'somebody.else'},{id:'17841400000000002',username:me.username},{username:me.username},{data:[]},{data:[me,me]}])await assert.rejects(fixture({me:value}).api.exchange('code','fixture.creator'),e=>e instanceof InstagramFailure);
});
test('each required read permission must be granted before long-token or identity requests',async()=>{
 for(const value of ['instagram_business_basic','instagram_business_manage_insights',{},['instagram_business_basic',4]]){
  const {api,calls}=fixture({short:{...short.data[0],permissions:value}});
  await assert.rejects(api.exchange('code','fixture.creator'),refuses('scope'));assert.equal(calls.length,1);
 }
});
test('missing, string, negative, fractional and unbounded expiry or token type never become a default 60-day grant',async()=>{
 for(const patch of [{expires_in:undefined},{expires_in:'4321'},{expires_in:0},{expires_in:-1},{expires_in:1.2},{expires_in:400*86400},{token_type:'unknown'},{access_token:42}])await assert.rejects(fixture({long:{...long,...patch}}).api.exchange('code','fixture.creator'),refuses('incompatible'));
});
test('refresh uses the official token-only endpoint and actual expiry without an automatic retry',async()=>{
 const {api,calls}=fixture(),result=await api.refresh('SYNTHETIC_PREVIOUS');
 assert.equal(result.accessToken,long.access_token);assert.equal(result.expiresAt,new Date(now+4321000).toISOString());
 assert.equal(calls.length,1);assert.equal(calls[0].url.pathname,'/refresh_access_token');assert.equal(calls[0].url.searchParams.get('access_token'),'SYNTHETIC_PREVIOUS');
 assert.equal(calls[0].url.searchParams.has('client_secret'),false);
});
test('confirmed rate limits remain retryable while 5xx and lost refresh outcomes stay uncertain and sanitized',async()=>{
 for(const [status,code,kind,uncertain] of [[400,4,'unavailable',false],[429,4,'unavailable',false],[503,4,'unavailable',true],[400,190,'expired',false],[400,200,'denied',false]]){
  const {api,calls}=fixture({refresh:new Response(JSON.stringify({error:{code,message:config.appSecret}}),{status})});
  await assert.rejects(api.refresh('SYNTHETIC_PREVIOUS'),refuses(kind,uncertain));assert.equal(calls.length,1);
 }
 const {api,calls}=fixture({refresh:()=>{throw Error(config.appSecret+' SYNTHETIC_LONG');}});
 await assert.rejects(api.refresh('SYNTHETIC_PREVIOUS'),refuses('unavailable',true));assert.equal(calls.length,1);
});
test('redirect and oversized responses are refused before provider material can escape to another host',async()=>{
 const redirected=new Response('{}');Object.defineProperty(redirected,'redirected',{value:true});
 for(const response of [redirected,new Response('{}',{headers:{'Content-Length':'1000001'}}),new Response('x'.repeat(1000001))])await assert.rejects(fixture({refresh:response}).api.refresh('SYNTHETIC_PREVIOUS'),refuses('incompatible',true));
});
test('malformed JSON and provider error envelopes are not success or raw diagnostic text',async()=>{
 for(const value of [new Response('not JSON '+config.appSecret),{error:{code:999,message:config.appSecret}},null,[],{data:[]}])await assert.rejects(fixture({short:value}).api.exchange('code','fixture.creator'),e=>e instanceof InstagramFailure&&!e.message.includes(config.appSecret));
});
