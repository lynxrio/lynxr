import test from 'node:test';
import assert from 'node:assert/strict';
import {createLynxrClient} from '../src/client';
import {officialAuthorizationUrl,parseConnections,parsePosts,socialApi} from '../src/social-api';
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',origin='https://social-contract.invalid',key='sb_publishable_fixture';
function fixture(){
 const values=new Map<string,string>(),storage={getItem:async(k:string)=>values.get(k)??null,setItem:async(k:string,v:string)=>{values.set(k,v);},removeItem:async(k:string)=>{values.delete(k);}};
 let after:(()=>Promise<void>)|null=null;const calls:{path:string;body:unknown;auth:string|null}[]=[];
 const request:typeof fetch=async(input,init)=>{
  const req=new Request(input,init),url=new URL(req.url);
  if(url.pathname==='/auth/v1/token'){const body=await req.json(),id=body.email==='b@example.invalid'?b:a;return Response.json({access_token:'fixture-'+id,refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user:{id,email:body.email,aud:'authenticated',role:'authenticated',created_at:'2026-12-21T00:00:00Z',app_metadata:{},user_metadata:{}}});}
  calls.push({path:url.pathname,body:req.method==='POST'?await req.json():null,auth:req.headers.get('Authorization')});assert.equal(init?.redirect,'error');
  let response:Response;
  if(url.pathname==='/rest/v1/lynxr_profiles'){assert.equal(url.searchParams.get('creator_id'),'eq.'+a);response=Response.json([]);}
  else if(url.pathname==='/rest/v1/rpc/my_insights')response=Response.json({platforms:{instagram:false,tiktok:false},connected:[]});
  else if(url.pathname==='/rest/v1/rpc/my_connected_account_evidence')response=Response.json({version:1,accounts:[]});
  else if(url.pathname==='/functions/v1/insights-connect'){const body=calls.at(-1)!.body as {action:string};response=Response.json(body.action==='disconnect'?{ok:true,localRemoved:true,remoteRevocation:'unconfirmed'}:{ok:true,cached:false});}
  else if(url.pathname==='/rest/v1/lynxr_posts'){assert.equal(url.searchParams.get('creator_id'),'eq.'+a);response=Response.json([]);}
  else response=Response.json({ok:true});
  if(after)await after();return response;
 };
 const client=createLynxrClient(origin,key,storage,request,true);
 const signin=(id=a)=>client.auth.signInWithPassword({email:id===a?'a@example.invalid':'b@example.invalid',password:'synthetic-password'});
 return {signin,api:socialApi(client,a,origin,key,request),calls,set after(v:(()=>Promise<void>)|null){after=v;}};
}
test('existing social reads are owner-filtered, pinned and never turn unavailable into fake connections',async()=>{
 const f=fixture();await f.signin();assert.deepEqual(await f.api.connections(),{platforms:{instagram:false,tiktok:false},connected:[],profiles:[]});assert.deepEqual(await f.api.posts(),[]);assert.ok(f.calls.every(c=>c.auth==='Bearer fixture-'+a));
 assert.throws(()=>parseConnections({},[]));assert.throws(()=>parseConnections({platforms:{instagram:true,tiktok:false},connected:[{platform:'instagram',handle:'a',since:'invalid',status:'active'}]},[]));
});
test('account switches reject reads and original-owner mutations never inherit a new token',async()=>{
 const f=fixture();await f.signin();f.after=async()=>{await f.signin(b);};await assert.rejects(f.api.disconnect('instagram','creator'),/account changed/);assert.equal(f.calls.length,1);assert.equal(f.calls[0].auth,'Bearer fixture-'+a);
 await assert.rejects(f.api.posts(),/account changed/);assert.equal(f.calls.length,1);
});
test('profile tracking requires explicit permission and allowlisted public handle',async()=>{
 const f=fixture();await f.signin();await assert.rejects(f.api.add('instagram','creator',false),/Authorize/);await assert.rejects(f.api.add('instagram','../bad',true));assert.equal(f.calls.length,0);await f.api.add('instagram','creator',true);assert.deepEqual(f.calls[0].body,{p_platform:'instagram',p_handle:'creator'});
});
test('only exact official OAuth destinations can open; client never builds provider state',()=>{
 const valid='https://www.instagram.com/oauth/authorize?state=server-fixture&response_type=code';assert.equal(officialAuthorizationUrl(valid,'instagram'),valid);
 for(const value of ['https://evil.invalid/oauth/authorize?state=x&response_type=code','https://www.instagram.com.evil.invalid/oauth/authorize?state=x&response_type=code','https://www.instagram.com@evil.invalid/oauth/authorize?state=x&response_type=code','https://www.instagram.com/oauth/authorize?response_type=code','http://www.instagram.com/oauth/authorize?state=x&response_type=code'])assert.throws(()=>officialAuthorizationUrl(value,'instagram'));
});
test('publication metrics retain nulls and reject unsupported links or invented counts',()=>{
 const p={id:1,platform:'instagram',handle:'creator',url:'https://www.instagram.com/reel/FixtureABC1/',caption:null,posted_at:null,views:null,likes:0,comments:null,metrics_at:null,origin:'tracked',adaptation_id:null};assert.equal(parsePosts([p])[0].views,null);
 for(const patch of [{views:-1},{likes:1.5},{metrics_at:'invalid'},{url:'https://evil.invalid/reel/x'}])assert.throws(()=>parsePosts([{...p,...patch}]));
});
test('Display evidence and explicit sync/disconnect use owner-fenced real service contracts',async()=>{
 const f=fixture();await f.signin();assert.deepEqual(await f.api.evidence(),[]);
 assert.deepEqual(await f.api.sync('tiktok','creator'),{cached:false});
 assert.deepEqual(await f.api.disconnect('tiktok','creator'),{remoteRevocation:'unconfirmed'});
 assert.deepEqual(f.calls[1].body,{action:'sync',platform:'tiktok',handle:'creator'});
 await assert.rejects(()=>f.api.sync('instagram','creator'));
 const g=fixture();await g.signin();g.after=async()=>{await g.signin(b);};await assert.rejects(()=>g.api.evidence(),/account changed/);
});
test('distribution blocks every provider operation before any outbound request',async()=>{
 const f=fixture();await f.signin();
 const previous=process.env.EXPO_PUBLIC_APP_STORE_RELEASE;
 process.env.EXPO_PUBLIC_APP_STORE_RELEASE='1';
 try{
  for(const run of [()=>f.api.connections(),()=>f.api.posts(),()=>f.api.evidence(),
   ()=>f.api.sync('tiktok','creator'),()=>f.api.start('instagram','creator'),
   ()=>f.api.add('instagram','creator',true),()=>f.api.check('instagram','creator'),
   ()=>f.api.remove('instagram','creator'),()=>f.api.disconnect('tiktok','creator'),
   ()=>f.api.disconnect('instagram','creator')])await assert.rejects(run,/unavailable in this version/);
  assert.equal(f.calls.length,0);
 }finally{if(previous===undefined)delete process.env.EXPO_PUBLIC_APP_STORE_RELEASE;else process.env.EXPO_PUBLIC_APP_STORE_RELEASE=previous;}
});
