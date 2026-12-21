// No-network protocol fixtures. No real TikTok authorization, metrics or posts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tiktokDisplay,TikTokFailure,displayScopes,DISPLAY_API} from './_shared/tiktok-display.ts';
import Evidence from '../../shared/social-evidence.js';

const NOW=Date.parse('2026-12-21T00:00:00Z');
const scopes='user.info.basic,user.info.profile,video.list,user.info.stats';
const config={clientKey:'public-fixture-key',clientSecret:'private-fixture-secret',redirectUri:'https://sb.test/functions/v1/insights-connect/tt',scopes};
const token={access_token:'act.FIXTURE_ACCESS',refresh_token:'rft.FIXTURE_REFRESH',open_id:'fixture-open-id',expires_in:7200,refresh_expires_in:15552000,scope:scopes,token_type:'Bearer'};
const grant={accessToken:token.access_token,refreshToken:token.refresh_token,openId:token.open_id,scopes:scopes.split(','),expiresAt:new Date(NOW+7200000).toISOString(),refreshExpiresAt:new Date(NOW+15552000000).toISOString()};
const user={data:{user:{open_id:token.open_id,username:'fixture.creator',follower_count:0,following_count:3,likes_count:15,video_count:2}},error:{code:'ok'}};
const item=(id='7311000000000000001')=>({id,share_url:`https://www.tiktok.com/@fixture.creator/video/${id}?tracking=remove`,video_description:'Authored protocol fixture',create_time:NOW/1000-86400,duration:12,view_count:0,like_count:0,comment_count:null});
const list=(videos=[],has_more=false,cursor=100)=>({data:{videos,has_more,cursor},error:{code:'ok'}});
const response=(value,status=200)=>new Response(value===undefined?null:JSON.stringify(value),{status});
function harness(replies,options={}){
 const calls=[];
 const api=tiktokDisplay({...config,...options},async(url,init)=>{
  calls.push({url:String(url),init});
  assert.ok(replies.length,'unexpected request');
  const reply=replies.shift();
  return typeof reply==='function'?reply(url,init):reply;
 },()=>NOW);
 return {api,calls};
}
function fail(kind,uncertain){return e=>{assert.ok(e instanceof TikTokFailure);assert.equal(e.kind,kind);if(uncertain!==undefined)assert.equal(e.uncertain,uncertain);assert.ok(![config.clientSecret,token.access_token,token.refresh_token].some(v=>String(e).includes(v)));return true;};}

test('configuration refuses guessed, publishing or missing Display scopes and insecure callbacks',()=>{
 for(const value of ['', 'user.info.basic,video.list',scopes+',video.publish',scopes+',discovery.cml.read',scopes+',video.list'])assert.throws(()=>displayScopes(value),fail('configuration'));
 for(const redirectUri of ['http://sb.test/tt','https://user:password@sb.test/tt','https://sb.test/tt?key=secret','https://sb.test/tt#fragment'])assert.throws(()=>tiktokDisplay({...config,redirectUri}),fail('configuration'));
});
test('authorization uses exact web callback, official host and scopes without client secret',()=>{
 const {api}=harness([]);const u=new URL(api.authorizationUrl('a'.repeat(43)));
 assert.equal(u.origin+u.pathname,'https://www.tiktok.com/v2/auth/authorize/');
 assert.equal(u.searchParams.get('redirect_uri'),config.redirectUri);assert.equal(u.searchParams.get('scope'),scopes);
 assert.equal(u.searchParams.get('client_key'),config.clientKey);assert.equal(u.searchParams.get('response_type'),'code');
 assert.ok(!u.href.includes(config.clientSecret));assert.throws(()=>api.authorizationUrl('short'),fail('configuration'));
});
test('exchange uses the documented top-level envelope, actual expiry and optional SDK verifier',async()=>{
 const {api,calls}=harness([response(token)]);
 assert.deepEqual(await api.exchange('fixture-code','v'.repeat(43)),grant);
 const call=calls[0],body=call.init.body;
 assert.equal(call.url,'https://open.tiktokapis.com/v2/oauth/token/');assert.equal(call.init.method,'POST');
 assert.equal(call.init.redirect,'error');assert.ok(call.init.signal);assert.equal(body.get('code_verifier'),'v'.repeat(43));
 assert.equal(body.get('client_secret'),config.clientSecret);assert.equal(body.get('redirect_uri'),config.redirectUri);
 const old=harness([response({code:0,data:token})]);await assert.rejects(()=>old.api.exchange('code'),fail('incompatible',true));
 for(const patch of [{scope:'user.info.basic'},{token_type:4},{expires_in:0},{refresh_expires_in:-1},{open_id:''}]){
  const h=harness([response({...token,...patch})]);await assert.rejects(()=>h.api.exchange('code'),e=>e instanceof TikTokFailure);
 }
});
test('rotating refresh preserves returned values and rejects another authorized identity',async()=>{
 const next={...token,access_token:'act.ROTATED_FIXTURE',refresh_token:'rft.ROTATED_FIXTURE',expires_in:600};
 const {api,calls}=harness([response(next)]);const result=await api.refresh(grant);
 assert.equal(result.refreshToken,next.refresh_token);assert.equal(result.expiresAt,new Date(NOW+600000).toISOString());
 assert.equal(calls[0].init.body.get('grant_type'),'refresh_token');assert.equal(calls[0].init.body.get('refresh_token'),grant.refreshToken);
 const other=harness([response({...next,open_id:'another-owner'})]);await assert.rejects(()=>other.api.refresh(grant),fail('identity',true));
});
test('identity must confirm both state-bound handle and token-bound open_id',async()=>{
 for(const data of [{user:{...user.data.user,username:'someone.else'}},{user:{...user.data.user,open_id:'another-owner'}},{user:{}},{}]){
  const h=harness([response({data,error:{code:'ok'}})]);await assert.rejects(()=>h.api.identity(grant,'fixture.creator'),fail('identity'));
 }
 const h=harness([response({...user,data:{user:{...user.data.user,username:'FIXTURE.CREATOR'}}})]);
 assert.equal((await h.api.identity(grant,'fixture.creator')).account.followers,0);
});
test('snapshot preserves zero and unknown independently and never invents watch time or retention',async()=>{
 const {api,calls}=harness([response(user),response(list([item()]))]);const result=await api.snapshot(grant,'fixture.creator');
 assert.equal(result.provider,DISPLAY_API);assert.equal(result.observedAt,new Date(NOW).toISOString());
 assert.deepEqual(result.account,{followers:0,following:3,likes:15,publicVideos:2});
 assert.equal(result.videos[0].views,0);assert.equal(result.videos[0].shares,null);assert.equal(result.videos[0].comments,null);
 assert.ok(!result.videos[0].url.includes('?'));assert.equal(result.coverage.hasMore,false);assert.equal(result.coverage.pages,1);
 assert.ok(!['avg_watch_ms','finished_rate','retention','watchTime'].some(k=>JSON.stringify(result).includes(k)));
 assert.equal(calls[1].init.headers.Authorization,`Bearer ${token.access_token}`);
 assert.deepEqual(JSON.parse(calls[1].init.body),{max_count:20});
 assert.equal(Evidence.parseEvidence({version:1,accounts:[{platform:'tiktok',handle:'fixture.creator',snapshot:result}]}).length,1);
 const empty=harness([response(user),response(list())]);assert.deepEqual((await empty.api.snapshot(grant,'fixture.creator')).videos,[]);
});
test('statistics are requested only with configured and granted stats permission',async()=>{
 for(const [options,g] of [[{scopes:scopes.replace(',user.info.stats','')},grant],[{}, {...grant,scopes:grant.scopes.filter(s=>s!=='user.info.stats')}]]){
  const {api,calls}=harness([response(user),response(list())],options);const result=await api.snapshot(g,'fixture.creator');
  assert.ok(!calls[0].url.includes('follower_count'));assert.equal(result.coverage.statisticsAuthorized,false);
  assert.deepEqual(result.account,{followers:null,following:null,likes:null,publicVideos:null});
 }
});
test('pagination deduplicates actual IDs, reports truncation and stops at 100 observations',async()=>{
 const replies=[response(user)];
 for(let page=0;page<5;page++)replies.push(response(list(Array.from({length:20},(_,n)=>item(String(7311000000000000000n+BigInt(page*20+n)))),true,1000-page)));
 const {api,calls}=harness(replies);const result=await api.snapshot(grant,'fixture.creator');
 assert.equal(result.videos.length,100);assert.equal(result.coverage.hasMore,true);assert.equal(result.coverage.pages,5);assert.equal(calls.length,6);
 const dup=harness([response(user),response(list([item()],true,400)),response(list([item()],false,300))]);
 assert.equal((await dup.api.snapshot(grant,'fixture.creator')).videos.length,1);
});
test('malformed counts, source links, pagination and provider envelopes fail instead of fabricating',async()=>{
 for(const patch of [{view_count:'20'},{view_count:-1},{duration:'12'},{share_url:'not-a-url'},{share_url:'https://evil.test/video/1'},{share_url:'https://www.tiktok.com/@owner/video/999'},{create_time:'yesterday'}]){
  const h=harness([response(user),response(list([{...item(),...patch}]))]);await assert.rejects(()=>h.api.snapshot(grant,'fixture.creator'),fail('incompatible'));
 }
 for(const body of [{data:{videos:[],has_more:true,cursor:null},error:{code:'ok'}},{data:{videos:[],has_more:'yes'},error:{code:'ok'}},{data:{videos:[]}}]){
  const h=harness([response(user),response(body)]);await assert.rejects(()=>h.api.snapshot(grant,'fixture.creator'),fail('incompatible'));
 }
 const loop=harness([response(user),response(list([],true,400)),response(list([],true,400))]);await assert.rejects(()=>loop.api.snapshot(grant,'fixture.creator'),fail('incompatible'));
});
test('errors are sanitized and mutating network/5xx outcomes remain uncertain without auto retry',async()=>{
 for(const reply of [()=>{throw Error(`request ${config.clientSecret} ${token.refresh_token}`);},response({error:'server_error',error_description:config.clientSecret},503),new Response('not json',{status:200})]){
  const {api,calls}=harness([reply]);await assert.rejects(()=>api.refresh(grant),e=>{fail(e.kind,true)(e);return true;});assert.equal(calls.length,1);
 }
 const expired=harness([response({error:'invalid_grant',error_description:token.refresh_token},400)]);
 await assert.rejects(()=>expired.api.refresh(grant),fail('expired',false));
 const denied=harness([response({error:{code:'scope_not_authorized',message:config.clientSecret}},403)]);
 await assert.rejects(()=>denied.api.identity(grant,'fixture.creator'),fail('denied',false));
 const read=harness([()=>{throw Error('offline');}]);await assert.rejects(()=>read.api.identity(grant,'fixture.creator'),fail('unavailable',false));
});
test('revocation sends the token only in a form body and accepts an empty success response',async()=>{
 const {api,calls}=harness([response(undefined)]);assert.equal(await api.revoke(grant),undefined);
 assert.equal(calls[0].url,'https://open.tiktokapis.com/v2/oauth/revoke/');assert.equal(calls[0].init.body.get('token'),token.access_token);
 assert.ok(!calls[0].url.includes(token.access_token));
});
test('oversized or redirected responses refuse without exposing body or following another host',async()=>{
 const big=harness([new Response('x',{headers:{'content-length':'1000001'}})]);await assert.rejects(()=>big.api.exchange('code'),fail('incompatible',true));
 const responseObject=response(token);Object.defineProperty(responseObject,'redirected',{value:true});
 const redirect=harness([responseObject]);await assert.rejects(()=>redirect.api.exchange('code'),fail('incompatible',true));
 const streamed=harness([new Response('x'.repeat(1000001))]);await assert.rejects(()=>streamed.api.exchange('code'),fail('incompatible',true));
});
