import assert from 'node:assert/strict';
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
  console.log('PASS real local SDK → Auth → owner RLS → CAS brand/script/profile → entitlement contracts; foreign reads/writes and stale updates rejected.');
  await Promise.all([a.auth.stopAutoRefresh(),b.auth.stopAutoRefresh()]);
}
run().catch(()=>{console.error('FAIL isolated parity contract flow (details withheld to avoid session disclosure).');process.exitCode=1;});
