// Actual shared contract and dashboard functions, synthetic DOM/RPC fixtures.
// No production requests or staff credentials are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const F=require('../../shared/feedback.js');
const P=require('../../shared/product.js');
const source=fs.readFileSync(new URL('../../app.js',import.meta.url),'utf8');
const logic=source.slice(source.indexOf('const FB_STATE ='),source.indexOf('// ---------- Sending a brief'));
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const ID='20000000-0000-4000-8000-000000000001',OTHER='20000000-0000-4000-8000-000000000002';
const raw=(id=ID)=>({id,revision:1,status:'new',priority:'normal',message:JSON.stringify({version:1,category:'rating',consent:true,rating:4,message:'Synthetic report',context:{stage:'script',platform:'ios',build:'22'}})});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness(fetch=async()=>[]) {
 const messages=[],host={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[],replaceChildren(){this.innerHTML='';}};
 const context={LynxrFeedback:F,SB_UID:A,SB_TOKEN:'synthetic-fixture',SB_SESSION_KEY:'synthetic-session',SB_FEEDBACK_RESET:()=>{},
   sbLoadSession:()=>({user:{id:context.SB_UID}}),sbFetch:fetch,CM_MODE:false,window:{addEventListener:()=>{}},
   document:{getElementById:()=>host},CSS:{escape:x=>x},
   cbMsg:(el,msg)=>messages.push(msg),cbError:ex=>ex.code||'',armDelete:()=>{},
   escapeHtml:value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))};
 vm.createContext(context);vm.runInContext(logic,context);
 const state=vm.runInContext('FB_STATE',context);
 Object.assign(state,{owner:A,workflowReady:true,loaded:true,rows:[F.normalizeFeedbackRow(raw()),F.normalizeFeedbackRow(raw(OTHER))],assignees:[{id:B,label:'Synthetic engineer'}]});
 return {context,state,host,messages,run:code=>vm.runInContext(code,context)};
}
test('general, billing and account feedback retain explicit consent in both contracts',()=>{
 for(const category of ['general','billing','account']) {
  const input={category,message:'Synthetic report',consent:true};
  assert.deepEqual(F.buildFeedbackEnvelope(input),P.feedbackEnvelope(input));
  assert.throws(()=>F.buildFeedbackEnvelope({...input,consent:false}));
  assert.throws(()=>P.feedbackEnvelope({...input,consent:false}));
 }
});
test('normalization retains workflow metadata but exports omit staff identity, links and notes',()=>{
 const row=F.normalizeFeedbackRow({...raw(),assigned_to:B,related_to:OTHER,resolution_note:'Private staff note'});
 assert.equal(row.assignedTo,B);assert.equal(row.relatedTo,OTHER);assert.equal(row.revision,1);
 const [item]=F.redactFeedbackForExport([row],{normalized:true});
 assert.equal(item.rating,4);assert.equal(item.build,'22');
 for(const field of ['assignedTo','relatedTo','revision','resolutionNote'])assert.equal(field in item,false);
 assert.ok(!JSON.stringify(item).includes(B));
});
test('triage request rejects missing revisions, self links, malformed IDs and overlong notes',()=>{
 const row=F.normalizeFeedbackRow(raw()),draft={revision:1,status:'triaged',priority:'high',resolutionNote:'Reviewed',actionRef:'PR #42',assignedTo:B,relatedTo:OTHER};
 const body=F.triageUpdate(row,draft);assert.equal(body.p_expected_revision,1);assert.equal(body.p_assigned_to,B);
 for(const edit of [{revision:null},{revision:0},{status:'bogus'},{assignedTo:'email@example.invalid'},{relatedTo:ID},{resolutionNote:'x'.repeat(2001)}])assert.throws(()=>F.triageUpdate(row,{...draft,...edit}));
 assert.throws(()=>F.normalizeAssignees([{id:B,label:'x'},{id:B,label:'duplicate'}]));
 assert.throws(()=>F.normalizeAssignees([{id:'not-a-uuid',label:'bad'}]));
});
test('actual save uses one CAS request, retains structured metadata and other drafts',async()=>{
 const pending=deferred();let calls=0,body;
 const h=harness(async(path,options)=>{assert.equal(path,'/rest/v1/rpc/staff_update_feedback_v2');body=JSON.parse(options.body);calls++;return pending.promise;});
 h.state.drafts.set(OTHER,{...h.run('fbDraft(FB_STATE.rows[1])'),resolutionNote:'Other unsaved work'});
 const save=h.run(`fbSaveDraft(SB_UID,'${ID}')`);
 assert.equal(await h.run(`fbSaveDraft(SB_UID,'${ID}')`),null);assert.equal(calls,1);assert.equal(body.p_expected_revision,1);
 pending.resolve({ok:true,id:ID,revision:2,status:'triaged',priority:'high',assigned_to:B});await save;
 assert.equal(h.state.rows[0].rating,4);assert.equal(h.state.rows[0].context.build,'22');assert.equal(h.state.rows[0].revision,2);
 assert.equal(h.state.drafts.get(OTHER).resolutionNote,'Other unsaved work');assert.equal(h.state.saving.size,0);
});
test('conflicts and unconfirmed responses retain the original draft and revision',async()=>{
 for(const response of [{ok:false,why:'conflict'},{ok:true,id:OTHER,revision:2,status:'resolved',priority:'high'},{ok:true,id:ID,revision:1,status:'resolved',priority:'high'}]){
  const h=harness(async()=>response);h.state.drafts.set(ID,{...h.run('fbDraft(FB_STATE.rows[0])'),resolutionNote:'Keep me'});
  await assert.rejects(h.run(`fbSaveDraft(SB_UID,'${ID}')`));
  assert.equal(h.state.drafts.get(ID).resolutionNote,'Keep me');assert.equal(h.state.rows[0].revision,1);
 }
});
test('overlapping account loads cannot let the previous owner wipe or expose the new queue',async()=>{
 const first=deferred(),second=deferred();let lists=0;
 const h=harness(path=>path.endsWith('staff_feedback_list')?(++lists===1?first.promise:second.promise):Promise.resolve([{id:B,label:'Synthetic'}]));
 const old=h.run('fbLoad()');h.context.SB_UID=B;const current=h.run('fbLoad()');
 second.resolve([{...raw(OTHER),message:'Account B only'}]);await current;
 first.resolve([{...raw(),message:'Private account A response'}]);await old;
 assert.equal(h.state.owner,B);assert.equal(h.state.rows.length,1);assert.equal(h.state.rows[0].id,OTHER);assert.ok(!h.host.innerHTML.includes('Private account A'));
});
test('logout and A-to-B-to-A changes fence an old save response and clear private drafts',async()=>{
 for(const next of [null,B]){
  const pending=deferred(),h=harness(()=>pending.promise);h.state.drafts.set(ID,{...h.run('fbDraft(FB_STATE.rows[0])'),resolutionNote:'private'});
  const save=h.run(`fbSaveDraft(SB_UID,'${ID}')`);
  h.context.SB_FEEDBACK_RESET(next);h.context.SB_UID=next;
  if(next){h.context.SB_FEEDBACK_RESET(A);h.context.SB_UID=A;h.state.owner=A;}
  pending.resolve({ok:true,id:ID,revision:2,status:'resolved',priority:'high'});assert.equal(await save,null);
  assert.equal(h.state.drafts.size,0);assert.equal(h.state.rows.length,0);
 }
});
test('missing workflow services remain read-only; staff denial clears cached private content',async()=>{
 const h=harness(async path=>{if(path.endsWith('staff_feedback_list'))return [raw()];throw Object.assign(new Error('missing fixture'),{code:'missing'});});
 await h.run('fbLoad()');assert.equal(h.state.workflowReady,false);assert.equal(h.state.rows.length,1);
 h.state.drafts.set(ID,{resolutionNote:'private'});
 h.context.sbFetch=async()=>{throw Object.assign(new Error('private provider detail'),{code:'denied'});};
 await h.run('fbLoad()');assert.equal(h.state.rows.length,0);assert.equal(h.state.drafts.size,0);assert.ok(!h.host.innerHTML.includes('private provider detail'));
});
test('render preserves draft fields through filtering and flags stale revisions while escaping text',()=>{
 const h=harness();h.state.drafts.set(ID,{...h.run('fbDraft(FB_STATE.rows[0])'),resolutionNote:'<script>private</script>',assignedTo:B});
 h.state.query='does-not-match';h.run('renderFeedbackAdmin()');assert.ok(!h.host.innerHTML.includes('data-fb-card='));
 h.state.query='';h.state.rows[0].revision=2;h.run('renderFeedbackAdmin()');
 assert.ok(h.host.innerHTML.includes('&lt;script&gt;private&lt;/script&gt;'));assert.ok(!h.host.innerHTML.includes('<script>private'));
 assert.match(h.host.innerHTML,/Another update arrived/);assert.equal(h.state.drafts.get(ID).revision,1);
});
test('platform and priority filters use actual report metadata and keep drafts intact',()=>{
 const h=harness();h.state.rows[1].context=null;h.state.rows[1].priority='urgent';
 h.state.drafts.set(ID,{...h.run('fbDraft(FB_STATE.rows[0])'),resolutionNote:'Keep this draft'});
 h.state.platformFilter='ios';assert.equal(h.run('fbFilteredRows()').length,1);
 h.state.platformFilter='unknown';assert.equal(h.run('fbFilteredRows()[0].id'),OTHER);
 h.state.platformFilter='all';h.state.priorityFilter='urgent';assert.equal(h.run('fbFilteredRows()[0].id'),OTHER);
 assert.equal(h.state.drafts.get(ID).resolutionNote,'Keep this draft');
});
test('actual form submission freezes fields, retains drafts and hides raw network errors',async()=>{
 const pending=deferred(),h=harness(()=>pending.promise),handlers={};
 const fields=['status','priority','action_ref','resolution_note','assigned_to','related_to'].map(name=>({name,value:({status:'triaged',priority:'high',resolution_note:'Unsaved note'})[name]||'',disabled:false}));
 for(const field of fields)fields[field.name]=field;
 const form={dataset:{fbId:ID},elements:fields,addEventListener:(name,fn)=>{handlers[name]=fn;},querySelector:()=>({disabled:false})};
 h.host.querySelectorAll=selector=>selector==='.fb-form'?[form]:[];
 h.run('renderFeedbackAdmin()');const save=handlers.submit({preventDefault(){}});
 assert.ok(fields.every(field=>field.disabled));pending.reject(new Error('secret-token@example.invalid'));await save;
 assert.ok(fields.every(field=>!field.disabled));assert.equal(h.state.drafts.get(ID).resolutionNote,'Unsaved note');
 assert.ok(!h.messages.join(' ').includes('secret-token'));assert.match(h.messages.at(-1),/draft is retained/);
});
