const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../../shared/product.js');
const now='2026-12-12T20:00:00Z';
function fixture(){return {name:'A',unknown:{preserved:true},brands:[{id:'brand',name:'Old',private:true}],adaptations:[{id:'script',brandId:'brand',status:'done',source:{provenance:'kept'},adaptation:{delivery:'silent',hook:'Original',beats:[{t:'0–3s',show:'Show',sourceRefs:['s']}],cta:'End'}}]};}
test('browser and native/Node execute the same product rules without platform globals',()=>{
  const scope={URL};vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/product.js'),'utf8'),scope);
  assert.deepEqual(JSON.parse(JSON.stringify(scope.LynxrProduct.flags)),P.flags);
  assert.equal(scope.LynxrProduct.normalizeEditText('  Same\n  Text '),P.normalizeEditText('  Same\n  Text '));
  assert.equal(P.flags.COACH_APP_LIVE,false);assert.equal(P.flags.TP_ENABLED,false);
  const job={id:'same-script',status:'done',brandId:'brand',source:{script:{segments:[[0,3,'Original words']]}}};
  for(const original of [false,true]) {
    const link=scope.LynxrProduct.recordingLink(job.id,original);
    assert.equal(link,P.recordingLink(job.id,original));
    assert.deepEqual(JSON.parse(JSON.stringify(scope.LynxrProduct.recordingIntent(link))),P.recordingIntent(link));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(scope.LynxrProduct.originalScript(job))),JSON.parse(JSON.stringify(P.originalScript(job))));
  for(const candidate of [job, null, {...job,status:'running'}, {...job,source:{},adaptation:{caption:'Post caption only'}}]) {
    assert.equal(scope.LynxrProduct.canRecordScript(candidate),P.canRecordScript(candidate));
  }
});
test('recording requires real spoken, visual or on-screen cues, never a completion badge or post caption alone',()=>{
  assert.equal(P.canRecordScript({status:'done',brandId:'brand',adaptation:{caption:'A post description'}}),false);
  assert.equal(P.canRecordScript({status:'done',source:{shots:[{visual:'   '}]}}),false);
  assert.equal(P.canRecordScript({status:'done',source:{shots:[{visual:'An actual visual cue'}]}}),true);
});
test('cloud edits preserve provenance, immutable original, silent delivery and beat timing',()=>{
  const old=fixture(), edited=P.mutateCreator(old,{kind:'script',id:'script',adaptation:{hook:'  My  Edit ',beats:[{show:' New  card '}]}},now);
  assert.equal(old.adaptations[0].adaptation.hook,'Original');
  const job=edited.adaptations[0];assert.equal(job.adaptation.hook,'My Edit');
  assert.equal(job.adaptation.delivery,'silent');assert.equal(job.adaptation.beats[0].t,'0–3s');
  assert.deepEqual(job.adaptation.beats[0].sourceRefs,['s']);assert.equal(job.adaptationOrig.hook,'Original');
  assert.deepEqual(edited.unknown,old.unknown);assert.deepEqual(job.source,old.adaptations[0].source);
  const again=P.mutateCreator(edited,{kind:'script',id:'script',adaptation:{hook:'Second'}},now);
  assert.equal(again.adaptations[0].adaptationOrig.hook,'Original');
});
test('reject arbitrary worker fields, foreign/missing jobs, changed beat structure and incomplete scripts',()=>{
  for(const command of [
    {kind:'script',id:'other',adaptation:{hook:'x'}},
    {kind:'script',id:'script',adaptation:{status:'running'}},
    {kind:'script',id:'script',adaptation:{beats:[]}},
    {kind:'script',id:'script',adaptation:{beats:[{sourceRefs:['fake']}]}},
    {kind:'brand',id:'brand',fields:{creator_id:'foreign'}},
    {kind:'brand',id:'missing',fields:{name:'x'}},
    {kind:'brand',id:'brand',create:true,fields:{name:'x'}}
  ]) assert.throws(()=>P.mutateCreator(fixture(),command,now));
  const d=fixture();d.adaptations[0].status='running';assert.throws(()=>P.mutateCreator(d,{kind:'script',id:'script',adaptation:{hook:'x'}},now));
});
test('brands and account name share validation and retain unknown stored fields',()=>{
  const d=fixture(),n=P.mutateCreator(d,{kind:'brand',id:'brand',fields:{name:' Renamed ',site:'https://example.invalid'}},now);
  assert.equal(n.brands[0].private,true);assert.equal(n.brands[0].name,'Renamed');
  assert.equal(P.mutateCreator(n,{kind:'profile',name:' Alice '},now).name,'Alice');
  assert.throws(()=>P.mutateCreator(d,{kind:'brand',id:'brand',fields:{name:' '}},now));
});
const allowance={used:30,granted:150,period_days:30,used_24h:30,daily_max:30,plan:'pro',features:['post_tracking'],next_room_at:now};
test('paid daily limits and rolling limits come from the server; incompatible responses fail closed',()=>{
  assert.deepEqual(P.allowanceState(allowance),{remaining:120,blocked:true,reason:'daily'});
  assert.equal(P.allowanceState({...allowance,used_24h:29}).blocked,false);
  for(const value of [null,{}, {...allowance,granted:'150'}, {...allowance,features:[1]}, {...allowance,used:-1}, {...allowance,next_room_at:'unknown'}]) assert.throws(()=>P.parseAllowance(value));
  assert.throws(()=>P.parsePlan({status:'active',plan_code:'pro',has_customer:true,features:[],plans:{pro:{label:'pro'}}}));
});
