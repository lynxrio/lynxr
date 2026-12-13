const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const P=require('../../shared/product');
const cases=require('../../shared/creator-revision-cases.json');
test('creator revisions conform in browser and native JS, without mutating inputs',()=>{
  const browser={URL}; vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/product'),'utf8'),browser);
  for(const implementation of [P,browser.LynxrProduct]) for(const c of cases) {
    const inputs=JSON.stringify([c.base,c.local,c.remote]);
    if(c.conflict) assert.throws(()=>implementation.mergeCreatorRevision(c.base,c.local,c.remote),{name:'CreatorRevisionConflict'},c.name);
    else assert.deepEqual(JSON.parse(JSON.stringify(implementation.mergeCreatorRevision(c.base,c.local,c.remote))),c.expected,c.name);
    assert.equal(JSON.stringify([c.base,c.local,c.remote]),inputs,c.name);
  }
  assert.equal({}.x,undefined);
});

// Run the real web save/pull code with controllable REST responses. This catches
// async races which a pure merge test cannot establish.
function webHarness(initial) {
  const source=fs.readFileSync(require.resolve('../../creator.js'),'utf8');
  const memory=new Map();
  const scope={LynxrProduct:P,URL,console,setTimeout,clearTimeout,JSON,
    SB_UID:'owner',BLANK_ME:{},ME:structuredClone(initial),
    CLOUD_BASE:structuredClone(initial),CLOUD_OWNER:'owner',SYNC_CONFLICT:false,
    SAVE_FLYING:null,SAVE_AGAIN:false,SAVE_PENDING:false,DIRTY:false,SAVE_T:null,
    SYNC_OK:true,RETRY_T:null,RETRY_N:0,SERVER_IDS:new Set(),SERVER_SEEN:false,
    revisionCopy:structuredClone, loadSession:()=>({user:{id:scope.SB_UID}}),
    editRevsNow:()=>({}),editSaveLanded:()=>{},editSaveFailed:()=>{},say:()=>{},
    saveLocalMe:()=>memory.set(scope.SB_UID,structuredClone(scope.ME)),
    renderSyncBadge:()=>{},scheduleRetry:()=>{scope.retries=(scope.retries||0)+1;},
    applyEditDrafts:()=>false,storedTheme:()=>true,normalizeMe:()=>false};
  vm.createContext(scope);
  vm.runInContext(source.slice(source.indexOf('async function creatorRow('),source.indexOf('/* The two moments')),scope);
  vm.runInContext(source.slice(source.indexOf('async function pull() {'),source.indexOf('function renderSyncBadge')),scope);
  return {scope,memory};
}
test('web retries lost CAS with fresh worker data and keeps edits typed in flight',async()=>{
  const {scope:s}=webHarness({name:'A',jobs:[{id:'a',status:'queued'}]});
  s.ME.name='B'; let writes=0;
  s.sbFetch=async(path,opts={})=>{
    if(!opts.method) return [{id:'owner',updated_at:`r${writes}`,data:{name:writes ? 'B':'A',jobs:[{id:'a',status:'done'}],unknown:true}}];
    assert.equal(opts.method,'PATCH'); assert.match(path,/updated_at=eq.r/);
    writes++; if(writes===1) {s.ME.name='C'; return [];}
    return [{id:'owner',updated_at:`r${writes}`,data:JSON.parse(opts.body).data}];
  };
  await s.save({now:true});
  assert.equal(writes,3); assert.equal(s.ME.name,'C'); assert.equal(s.ME.jobs[0].status,'done');
  assert.equal(s.ME.unknown,true); assert.equal(s.DIRTY,false);
});
test('web same-field conflict retains the local draft and stops retrying',async()=>{
  const {scope:s,memory}=webHarness({name:'A'});s.ME.name='B';
  s.sbFetch=async()=>[{id:'owner',updated_at:'r2',data:{name:'C'}}];
  await s.save({now:true});
  assert.equal(s.SYNC_CONFLICT,true);assert.equal(s.DIRTY,true);assert.equal(memory.get('owner').name,'B');assert.equal(s.retries,undefined);
});
test('web account change during read sends no write and cannot populate the next account',async()=>{
  const {scope:s}=webHarness({name:'A'});s.ME.name='B';let requests=0;
  s.sbFetch=async()=>{requests++;s.SB_UID='other';s.ME={name:'Other'};return [{id:'owner',updated_at:'r2',data:{name:'A'}}];};
  await s.save({now:true});assert.equal(requests,1);assert.equal(s.ME.name,'Other');
});
test('pull retains a remote deletion, without resurrecting acknowledged IDs',async()=>{
  const {scope:s}=webHarness({jobs:[{id:'a'}]});
  s.sbFetch=async()=>[{id:'owner',updated_at:'r2',data:{jobs:[]}}];
  await s.pull(); assert.equal(s.ME.jobs.length,0);
});
test('legacy dirty mirror without baseline cannot overwrite cloud data',async()=>{
  const {scope:s}=webHarness({name:'A'});s.CLOUD_BASE=null;s.DIRTY=true;
  s.sbFetch=async()=>[{id:'owner',updated_at:'r2',data:{name:'Remote'}}];
  await s.pull();assert.equal(s.SYNC_CONFLICT,true);assert.equal(s.ME.name,'A');
});
test('saved web autosave drafts never overwrite a newer native script',()=>{
  const source=fs.readFileSync(require.resolve('../../creator.js'),'utf8');
  const {scope:s}=webHarness({adaptations:[{id:'a',adaptation:{hook:'Native'}}]});
  s.EDIT_HOLD_MS=60000;s.editDraftsStore=()=>{};
  s.editDrafts=()=>({a:{savedAt:Date.now(),adaptation:{hook:'Old web'}}});
  vm.runInContext(source.slice(source.indexOf('function applyEditDrafts()'),source.indexOf('/** save()\'s run()')),s);
  assert.equal(s.applyEditDrafts(),false);assert.equal(s.ME.adaptations[0].adaptation.hook,'Native');
});
test('unsaved web autosave draft conflicts are retained without overwriting cloud edits',()=>{
  const source=fs.readFileSync(require.resolve('../../creator.js'),'utf8');
  const {scope:s}=webHarness({adaptations:[{id:'a',adaptation:{hook:'Native'}}]});
  const draft={base:{hook:'Original'},adaptation:{hook:'Web'},savedAt:0};
  s.EDIT_HOLD_MS=60000;s.editDraftsStore=()=>{};s.editDrafts=()=>({a:draft});
  vm.runInContext(source.slice(source.indexOf('function applyEditDrafts()'),source.indexOf('/** save()\'s run()')),s);
  s.applyEditDrafts();assert.equal(s.SYNC_CONFLICT,true);assert.equal(draft.adaptation.hook,'Web');
  assert.equal(s.ME.adaptations[0].adaptation.hook,'Native');
});
