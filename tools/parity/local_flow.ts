import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {analyzeBrief,confirmCampaign,initialValues,reviewMatches} from '../../shared/campaign';
import * as sharedProduct from '../../shared/product';
import { createLynxrClient } from '../../mobile/src/client';
import { productApi, ProductConflict } from '../../mobile/src/product-api';
const url=process.env.LYNXR_PARITY_LOCAL_URL!;
if(url!=='http://127.0.0.1:54421')throw Error('Local fixture flow refuses any other backend.');
const key=process.env.LYNXR_PARITY_LOCAL_KEY!, password=process.env.LYNXR_PARITY_FIXTURE_PASSWORD!;
const memory=()=>{const values=new Map<string,string>();return {getItem:async(k:string)=>values.get(k)??null,setItem:async(k:string,v:string)=>{values.set(k,v);},removeItem:async(k:string)=>{values.delete(k);}};};
async function run() {
  const a=createLynxrClient(url,key,memory(),fetch,true),b=createLynxrClient(url,key,memory(),fetch,true);
  const owners:string[]=[];
  for(const [client,email] of [[a,process.env.LYNXR_PARITY_FIXTURE_A],[b,process.env.LYNXR_PARITY_FIXTURE_B]] as const){
    const login=await client.auth.signInWithPassword({email:email!,password});
    assert.equal(login.error,null);owners.push(login.data.user!.id);
  }
  const api=productApi(a,owners[0]),other=productApi(b,owners[1]);
  let row=(await api.read())!;
  if(process.env.LYNXR_PARITY_VERIFY_GENERATION_RESULT==='1') {
    const completed=row.data.adaptations!.find(job=>job.id==='fixture-generation-request')!;
    assert.equal(completed.status,'done');assert.equal(completed.contractFixture,'synthetic; no inference');
    assert.equal(sharedProduct.canRecordScript(completed),true);
    assert.equal(row.data.name,'Concurrent fixture profile');
    console.log('PASS native SDK reads the shared queue’s explicitly synthetic completion; recording readiness uses shared rules. No inference or charge.');
    await Promise.all([a.auth.stopAutoRefresh(),b.auth.stopAutoRefresh()]);return;
  }
  row=(await api.update({kind:'brand',id:'fixture-brand',fields:{name:'Parity cloud brand',objective:'Shared web/mobile'}},row.updated_at))!;
  assert.equal((row.data.brands as {name:string}[])[0].name,'Parity cloud brand');
  row=(await api.update({kind:'script',id:'fixture-script',adaptation:{hook:'Edited cloud hook',beats:[{say:'Edited fixture words',do:'Keep timing',show:'Fixture only'}]}},row.updated_at))!;
  assert.equal(row.data.adaptations![0].adaptation!.hook,'Edited cloud hook');
  assert.equal(row.data.adaptations![0].adaptation!.beats![0].t,'0–3s');
  assert.equal((row.data.adaptations![0].adaptationOrig as {hook:string}).hook,'Original fixture');
  const stale=row.updated_at;
  row=(await api.update({kind:'profile',name:'Parity owner'},stale))!;
  await assert.rejects(api.update({kind:'profile',name:'Must not overwrite'},stale),ProductConflict);
  assert.equal((await api.read())!.data.name,'Parity owner');
  assert.equal(row.data.fixtureProvenance,'Synthetic fixture; no provider generation');
  const crossRead=await a.from('lynxr_creators').select('id,data,updated_at').eq('id',owners[1]).maybeSingle();
  assert.equal(crossRead.data,null);
  const before=(await other.read())!;
  const crossWrite=await a.from('lynxr_creators').update({data:{name:'Forbidden'}}).eq('id',owners[1]).eq('updated_at',before.updated_at).select('id,data,updated_at').maybeSingle();
  assert.equal(crossWrite.data,null);
  assert.equal((await other.read())!.data.name,before.data.name);
  await assert.rejects(productApi(a,owners[1]).read(),/account changed/);
  const plan=await api.entitlements();assert.ok(Number.isSafeInteger(plan.allowance.granted));assert.equal(typeof plan.plan.status,'string');
  const after=(await api.read())!;
  assert.equal(after.data.name,'Parity owner');
  // Actual browser persistence functions, actual local REST/RLS, and a native
  // SDK edit injected after the web read but before its conditional write.
  const source=fs.readFileSync(new URL('../../creator.js',import.meta.url),'utf8');
  const session=(await a.auth.getSession()).data.session!;
  let raced=false;
  const scope:any={LynxrProduct:sharedProduct,URL,JSON,setTimeout,clearTimeout,
    SB_URL:url,SB_KEY:key,SB_TOKEN:session.access_token,SB_UID:owners[0],SB_REFRESHING:null,
    BLANK_ME:{},ME:structuredClone(after.data),CLOUD_BASE:structuredClone(after.data),CLOUD_OWNER:owners[0],
    SYNC_CONFLICT:false,SAVE_FLYING:null,SAVE_AGAIN:false,SAVE_PENDING:false,DIRTY:false,SAVE_T:null,
    SYNC_OK:true,RETRY_T:null,RETRY_N:0,SERVER_IDS:new Set(),SERVER_SEEN:false,revisionCopy:structuredClone,
    loadSession:()=>session,editRevsNow:()=>({}),editSaveLanded:()=>{},editSaveFailed:()=>{},say:()=>{},
    saveLocalMe:()=>{},renderSyncBadge:()=>{},scheduleRetry:()=>{throw Error('Unexpected network retry');},
    fetch:async(input:RequestInfo|URL,init?:RequestInit)=>{
      if(init?.method==='PATCH'&&!raced) {
        raced=true;
        await api.update({kind:'brand',id:'fixture-brand',fields:{objective:'Native changed during web save'}},after.updated_at);
      }
      return fetch(input,init);
    }};
  vm.createContext(scope);
  vm.runInContext(source.slice(source.indexOf('async function sbFetch('),source.indexOf('// ---------- persistence ----------')),scope);
  vm.runInContext(source.slice(source.indexOf('async function creatorRow('),source.indexOf('/* The two moments')),scope);
  scope.ME.name='Web after native';
  await scope.save({now:true});
  assert.equal(raced,true);assert.equal(scope.DIRTY,false);assert.equal(scope.SYNC_CONFLICT,false);
  const coherent=(await api.read())!;
  assert.equal(coherent.data.name,'Web after native');
  assert.equal((coherent.data.brands as {objective:string}[])[0].objective,'Native changed during web save');
  const submission={id:'fixture-generation-request',userId:owners[0],url:'https://www.instagram.com/reel/CDUMkliABpa/',brand:'fixture-brand',consent:true as const,contract:'creator-v1' as const};
  assert.equal(await api.submit(submission),submission.id);
  assert.equal(await api.submit(submission),submission.id);
  const queued=(await api.read())!;
  assert.equal(queued.data.adaptations!.filter(job=>job.id===submission.id).length,1);
  assert.equal(queued.data.adaptations!.find(job=>job.id===submission.id)!.status,'queued');
  await assert.rejects(other.submit(submission),/another account/);
  const campaignApi=productApi(a,owners[0],{campaignWrites:true});
  const digest=async(text:string)=>createHash('sha256').update(text).digest('hex');
  const analysis=await analyzeBrief({kind:'forwarded_brief',text:'Brand: Authored isolated fixture\nProduct: Reusable cup\nMandatory messaging: Reuse the cup.'},digest);
  const campaign=await confirmCampaign(analysis,{id:'fixture-campaign',ownerId:owners[0],brandId:'fixture-brand',values:initialValues(analysis),reviewed:true,storageConsent:true},new Date().toISOString(),digest);
  const savedCampaign=await campaignApi.campaignSave(campaign,queued.updated_at);
  assert.equal(reviewMatches(campaign,(savedCampaign.data.campaigns as unknown[])[0]),true);
  await assert.rejects(productApi(b,owners[1],{campaignWrites:true}).campaignSave(campaign,(await other.read())!.updated_at),/another account/);
  const template=await campaignApi.campaignScript(campaign.id,'show-and-tell',savedCampaign.updated_at);
  const repeated=await campaignApi.campaignScript(campaign.id,'show-and-tell',template.row.updated_at);
  assert.equal(template.id,repeated.id);assert.equal(repeated.row.data.adaptations!.filter(a=>a.id===template.id).length,1);
  assert.equal(sharedProduct.canRecordScript(template.row.data.adaptations!.find(a=>a.id===template.id)),true);
  assert.equal((await other.read())!.data.campaigns,undefined);
  console.log('PASS real local owner campaign review, quoted evidence and once-only authored template readback; foreign owner rejected, no inference or media upload.');
  console.log('PASS real local SDK → Auth → owner RLS → CAS brand/script/profile → entitlement contracts; foreign reads/writes and stale updates rejected.');
  console.log('PASS actual web save retries a real stale REST revision and retains the concurrent native SDK edit.');
  console.log('PASS native SDK queues once into the web worker owner document, recovers its accepted request and rejects another account. No inference or charge.');
  await Promise.all([a.auth.stopAutoRefresh(),b.auth.stopAutoRefresh()]);
}
run().catch(()=>{console.error('FAIL isolated parity contract flow (details withheld to avoid session disclosure).');process.exitCode=1;});
