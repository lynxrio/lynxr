import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {analyzeBrief,confirmCampaign,initialValues,reviewMatches,templateContext} from '../../shared/campaign';
import { createLynxrClient, mobileTransport } from '../src/client';
import { productApi, ProductConflict } from '../src/product-api';
import { scriptEditPatch } from '../src/script-edit';
import type { CreatorRow } from '../src/contracts';
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
const origin='https://product-contract.invalid';
function fixture(options:{campaignWrites?:boolean}={}) {
  const memory=new Map<string,string>();
  const storage={getItem:async(k:string)=>memory.get(k)??null,setItem:async(k:string,v:string)=>{memory.set(k,v);},removeItem:async(k:string)=>{memory.delete(k);}};
  let row:CreatorRow|null={id:a,updated_at:'2026-12-12T12:00:00.000001+00:00',data:{name:'Before',other:'preserved',brands:[{id:'brand',name:'Before'}]}};
  const controls={race:false,afterRead:null as null|(()=>Promise<void>),malformed:false,writes:0,postStatus:200};
  const request:typeof fetch=async(input,init)=>{
    const req=new Request(input,init),u=new URL(req.url);
    if(u.pathname==='/auth/v1/token'){
      const body=await req.json(),id=body.email==='b@example.invalid'?b:a;
      return Response.json({access_token:'fixture-'+id,refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user:{id,email:body.email,aud:'authenticated',role:'authenticated',created_at:'2026-12-12T12:00:00Z',app_metadata:{},user_metadata:{}}});
    }
    if(u.pathname==='/rest/v1/lynxr_creators'){
      assert.equal(u.searchParams.get('id')??'eq.'+a,'eq.'+a);
      if(req.method==='GET'){
        const result=row?structuredClone(row):null;
        if(controls.afterRead)await controls.afterRead();
        return Response.json(result?[result]:[]);
      }
      controls.writes++;
      if(req.method==='PATCH' && u.searchParams.get('updated_at')!=='eq.'+row?.updated_at)return Response.json([]);
      if(controls.race)return Response.json([]);
      if(controls.postStatus!==200)return Response.json({code:'23505',message:'conflict'}, {status:409});
      const data=await req.json();
      row={id:a,data:data.data,updated_at:'2026-12-12T12:00:01.000001+00:00'};
      return Response.json(req.method==='POST'?row:[row]);
    }
    if(u.pathname.endsWith('/my_allowance'))return Response.json(controls.malformed?{}:{used:2,granted:150,period_days:30,used_24h:2,daily_max:30,plan:'pro',features:['post_tracking'],next_room_at:null});
    if(u.pathname.endsWith('/my_plan'))return Response.json({status:'active',plan_code:'pro',has_customer:true,features:['post_tracking'],plans:{pro:{label:'Pro',granted:150,period_days:30,daily_max:30,for_sale:true,features:['post_tracking']}}});
    throw Error('Unexpected path '+u.pathname);
  };
  const client=createLynxrClient(origin,'sb_publishable_fixture',storage,request,true);
  const signin=(id=a)=>client.auth.signInWithPassword({email:id===a?'a@example.invalid':'b@example.invalid',password:'public-fixture'});
  return {client,controls,signin,api:productApi(client,a,options),get row(){return row;},set row(v){row=v;}};
}
test('cloud edits use the owner row and preserve unrelated data through real SDK serialization',async()=>{
  const f=fixture();await f.signin();const row=await f.api.read();
  const result=await f.api.update({kind:'brand',id:'brand',fields:{name:'Renamed'}},row!.updated_at);
  assert.equal((result!.data.brands as {name:string}[])[0].name,'Renamed');assert.equal(result!.data.other,'preserved');assert.equal(f.controls.writes,1);
});
test('stale document and a race after read both reject without overwriting cloud state',async()=>{
  const f=fixture();await f.signin();
  await assert.rejects(f.api.update({kind:'profile',name:'New'},'old'),ProductConflict);
  assert.equal(f.controls.writes,0);
  f.controls.race=true;
  await assert.rejects(f.api.update({kind:'profile',name:'New'},f.row!.updated_at),ProductConflict);
  assert.equal(f.row!.data.name,'Before');
});
test('a missing creator row uses insert, and duplicate-row conflicts do not become upserts',async()=>{
  const f=fixture();await f.signin();f.row=null;
  assert.equal((await f.api.update({kind:'profile',name:'First'},null))!.data.name,'First');
  f.row=null;f.controls.postStatus=409;
  await assert.rejects(f.api.update({kind:'profile',name:'Must not overwrite'},null),ProductConflict);
});
test('account switch during cloud read is rejected before any write or payload delivery',async()=>{
  const f=fixture();await f.signin();
  f.controls.afterRead=async()=>{await f.signin(b);};
  await assert.rejects(f.api.read(),/account changed/);assert.equal(f.controls.writes,0);
});
test('script editor mutation is rejected if the owner changes before the conditional write',async()=>{
  const f=fixture();await f.signin();
  f.row!.data.adaptations=[{id:'script',status:'done',brandId:'brand',adaptation:{hook:'Original',beats:[{say:'Line'}]}}];
  const original=structuredClone(f.row!.data.adaptations);
  f.controls.afterRead=async()=>{await f.signin(b);};
  await assert.rejects(f.api.update({kind:'script',id:'script',adaptation:{hook:'Changed'}},f.row!.updated_at),/account changed/);
  assert.equal(f.controls.writes,0);assert.deepEqual(f.row!.data.adaptations,original);
});
test('editing one cloud script field does not normalize or replace untouched beat text',async()=>{
  const f=fixture();await f.signin();
  const originalBeat={say:'  Keep  this\nline exactly.  ',do:'Keep   this direction.',show:'Keep this card.'};
  f.row!.data.adaptations=[{id:'script',status:'done',brandId:'brand',adaptation:{hook:'Old hook',beats:[originalBeat]}}];
  const row=await f.api.read();
  const values={hook:'New hook',cta:'',caption:'',beats:[{say:'Keep this line exactly.',do:'Keep this direction.',show:'Keep this card.'}]};
  const patch=scriptEditPatch(values,new Set(['hook']));
  assert.deepEqual(patch,{hook:'New hook'});
  const saved=await f.api.update({kind:'script',id:'script',adaptation:patch},row!.updated_at);
  assert.equal(saved!.data.adaptations![0]!.adaptation!.hook,'New hook');
  assert.deepEqual(saved!.data.adaptations![0]!.adaptation!.beats![0],originalBeat);
});
test('entitlements share web RPCs and reject incompatible data instead of assuming a free plan',async()=>{
  const f=fixture();await f.signin();const data=await f.api.entitlements();
  assert.equal(data.allowance.plan,'pro');assert.equal(data.plan.plans.pro.granted,150);
  f.controls.malformed=true;await assert.rejects(f.api.entitlements(),/incompatible/);
});
test('transport rejects unversioned, unscoped, upsert-like and off-contract creator writes',async()=>{
  let calls=0;
  const request=mobileTransport(origin,async()=>{calls++;return Response.json([]);});
  const valid=origin+'/rest/v1/lynxr_creators?id=eq.'+a+'&updated_at=eq.2026-12-12T12%3A00%3A00Z&select=id%2Cdata%2Cupdated_at';
  await request(valid,{method:'PATCH',body:JSON.stringify({data:{name:'New'}})});
  for(const [url,body] of [
    [valid.replace('id=eq.'+a+'&',''),{data:{name:'bad'}}],
    [valid.replace(/&updated_at=[^&]+/,''),{data:{name:'bad'}}],
    [valid,{data:{},id:b}],
    [valid.replace('id=eq.'+a,'id=neq.'+a),{data:{}}],
    [valid+'&on_conflict=id',{data:{}}],
  ] as const)await assert.rejects(request(url,{method:'PATCH',body:JSON.stringify(body)}));
  assert.equal(calls,1);
});
const submission={id:'generation-request',userId:a,url:'https://www.instagram.com/reel/CDUMkliABpa/',brand:'brand',consent:true as const,contract:'creator-v1' as const};
test('native uses the web worker queue and retries the same accepted request without a second write',async()=>{
  const f=fixture();await f.signin();
  assert.equal(await f.api.submit(submission),submission.id);
  assert.equal(f.row!.data.adaptations![0].status,'queued');
  assert.equal(f.row!.data.adaptations![0].sourceUrl,submission.url);
  f.row!.data.adaptations![0].status='done';
  const writes=f.controls.writes;
  assert.equal(await f.api.submit(submission),submission.id);assert.equal(f.controls.writes,writes);
  assert.equal(await f.api.submit({...submission,id:'another-request'}),submission.id);assert.equal(f.controls.writes,writes);
});
test('native queue rejects foreign brands/accounts and legacy pending requests before a write',async()=>{
  const f=fixture();await f.signin();
  await assert.rejects(f.api.submit({...submission,userId:b}),/another account/);
  await assert.rejects(f.api.submit({...submission,brand:'foreign'}),/owned brand/);
  await assert.rejects(f.api.submit({...submission,contract:undefined}),/older generation service/);
  assert.equal(f.controls.writes,0);
});
test('native submission rebases a lost CAS without overwriting a concurrent profile edit',async()=>{
  const f=fixture();await f.signin();
  f.controls.afterRead=async()=>{f.controls.afterRead=null;f.row={...f.row!,updated_at:'2026-12-12T12:00:00.000002+00:00',data:{...f.row!.data,name:'Concurrent native/web profile'}};};
  assert.equal(await f.api.submit(submission),submission.id);assert.equal(f.controls.writes,2);
  assert.equal(f.row!.data.name,'Concurrent native/web profile');assert.equal(f.row!.data.adaptations!.length,1);
});
test('native submission stops repeated conflicts and fences account changes during the read',async()=>{
  const f=fixture();await f.signin();f.controls.race=true;
  await assert.rejects(f.api.submit(submission),ProductConflict);assert.equal(f.controls.writes,4);
  f.controls.race=false;f.controls.afterRead=async()=>{await f.signin(b);};
  await assert.rejects(f.api.submit(submission),/account changed/);assert.equal(f.controls.writes,4);
});

async function reviewedCampaign(){
 const digest=async(text:string)=>createHash('sha256').update(text).digest('hex');
 const analysis=await analyzeBrief({kind:'manual_email',text:'Brand: Authored fixture\nProduct: Cup\nDeliverables: One video'},digest);
 return confirmCampaign(analysis,{id:'fixture-campaign',ownerId:a,brandId:'brand',values:initialValues(analysis),reviewed:true,storageConsent:true},'2026-12-13T16:00:00Z',digest);
}
test('campaign cloud writes are release gated before any API write',async()=>{
 const f=fixture();await f.signin();await assert.rejects(f.api.campaignSave(await reviewedCampaign(),f.row!.updated_at),/reviewed writer release/);assert.equal(f.controls.writes,0);
});
test('campaign save and once-only template use the same owner revision contract',async()=>{
 const f=fixture({campaignWrites:true});await f.signin();const campaign=await reviewedCampaign();
 const saved=await f.api.campaignSave(campaign,f.row!.updated_at);assert.equal(reviewMatches(campaign,(saved.data.campaigns as unknown[])[0]),true);assert.equal(saved.data.other,'preserved');
 const result=await f.api.campaignScript(campaign.id,'show-and-tell',saved.updated_at);assert.equal(result.row.data.adaptations!.length,1);assert.equal(result.row.data.adaptations![0]!.noteKind,'campaign_template');
 const script=result.row.data.adaptations![0]!,context=templateContext(script);
 assert.equal(script.brandId,campaign.brandId);assert.equal(script.campaignSource?.campaignId,campaign.id);assert.equal(script.campaignSource?.ideaId,'show-and-tell');assert.equal(script.campaignSource?.sha256,campaign.source.sha256);
 assert.equal(context?.campaignId,campaign.id);assert.equal(context?.ideaId,'show-and-tell');assert.equal(context?.sourceSha256,campaign.source.sha256);
 const writes=f.controls.writes;assert.equal((await f.api.campaignScript(campaign.id,'show-and-tell',result.row.updated_at)).id,result.id);assert.equal(f.controls.writes,writes);
 await assert.rejects(f.api.campaignSave(campaign,'stale'),ProductConflict);
});
test('account change during campaign read retains the form and sends no write',async()=>{
 const f=fixture({campaignWrites:true});await f.signin();const campaign=await reviewedCampaign();f.controls.afterRead=async()=>{await f.signin(b);};
 await assert.rejects(f.api.campaignSave(campaign,f.row!.updated_at),/account changed/);assert.equal(f.controls.writes,0);
});
test('campaign template mutation is rejected if the owner changes before the conditional write',async()=>{
 const f=fixture({campaignWrites:true});await f.signin();const campaign=await reviewedCampaign();
 const saved=await f.api.campaignSave(campaign,f.row!.updated_at),before=structuredClone(f.row!.data);
 f.controls.afterRead=async()=>{await f.signin(b);};
 await assert.rejects(f.api.campaignScript(campaign.id,'show-and-tell',saved.updated_at),/account changed/);
 assert.equal(f.controls.writes,1);assert.deepEqual(f.row!.data,before);
});

test('onboarding saves are owner-scoped CAS writes and preserve existing Studio/cloud references',async()=>{
 const f=fixture();await f.signin();const expected=f.row!.updated_at;
 const result=await f.api.profileSave({name:'Creator',adult:true,niches:['tech'],step:'goals'},expected);
 assert.equal(result.data.creatorProfile?.step,'goals');assert.equal(result.data.other,'preserved');
 await assert.rejects(f.api.profileSave({step:'complete'},expected),ProductConflict);
});
test('profile draft cannot save after account switch or a concurrent writer',async()=>{
 const f=fixture();await f.signin();f.controls.afterRead=async()=>{await f.signin(b);};
 await assert.rejects(f.api.profileSave({name:'Private draft'},f.row!.updated_at),/account changed/);assert.equal(f.controls.writes,0);
 const g=fixture();await g.signin();g.controls.race=true;
 await assert.rejects(g.api.profileSave({adult:true,step:'niches'},g.row!.updated_at),ProductConflict);
});

test('share source cloud retries deduplicate without queuing inference or erasing cloud fields',async()=>{
 const f=fixture();await f.signin();const original=structuredClone(f.row!.data);
 const first=await f.api.sourceSave({id:'first',url:'https://www.instagram.com/reel/FixtureABC1/'});
 const again=await f.api.sourceSave({id:'retry',url:'https://www.instagram.com/reel/FixtureABC1/?utm_source=fixture'});
 assert.equal(first,again);assert.equal(f.controls.writes,1);assert.equal(f.row!.data.other,original.other);assert.deepEqual(f.row!.data.adaptations,original.adaptations);
 const revision=f.row!.updated_at;await f.api.sourceAction(first,'saved',revision);
 assert.deepEqual((f.row!.data.sourceStates as any).items[first].state,'saved');
 await assert.rejects(f.api.sourceAction(first,'dismissed','stale'),ProductConflict);
});
test('onboarding brand and next setup step commit in one owner-CAS write',async()=>{
 const f=fixture();await f.signin();const r=await f.api.profileSave({name:'Creator',adult:true,niches:['tech'],weeklyGoal:4,step:'voice'},f.row!.updated_at,{id:'20000000-0000-4000-8000-000000000001',create:true,fields:{name:'My brand'}});
 assert.equal(f.controls.writes,1);assert.equal((r.data.creatorProfile as {step:string}).step,'voice');assert.equal((r.data.brands as {name:string}[]).at(-1)!.name,'My brand');assert.equal(r.data.other,'preserved');
 const g=fixture();await g.signin();g.controls.race=true;
 await assert.rejects(g.api.profileSave({name:'Creator',adult:true,step:'voice'},g.row!.updated_at,{id:'20000000-0000-4000-8000-000000000001',create:true,fields:{name:'Do not save'}}),ProductConflict);
 assert.equal((g.row!.data.brands as unknown[]).length,1);assert.equal(g.row!.data.creatorProfile,undefined);
});
