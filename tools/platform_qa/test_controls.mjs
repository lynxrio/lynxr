// Execute actual creator helpers with deterministic DOM/network boundaries.
// These unit checks supplement (and do not replace) the recorded browser runs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../creator.js', import.meta.url), 'utf8');
function helper(start, end, bindings) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `Helper extraction contract changed: ${start}`);
  const context = vm.createContext(bindings);
  vm.runInContext(source.slice(a, b), context);
  return context;
}
let checks = 0;
function check(fn) { fn(); checks++; }
function armedButton() {
  let now = 0, next = 0;
  const timers = new Map(), listeners = {}, classes = new Set();
  const button = {innerHTML:'<svg>trash</svg>',classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},addEventListener:(k,fn)=>{listeners[k]=fn;}};
  let confirmed = 0, stopped = 0, prevented = 0;
  const context = helper('function armDelete(', '/** Short, speakable', {
    performance:{now:()=>now},setTimeout:(fn,ms)=>{timers.set(++next,{fn,at:now+ms});return next;},clearTimeout:id=>timers.delete(id),
  });
  context.armDelete(button,'Delete',()=>confirmed++);
  return {button, click:()=>listeners.click({stopPropagation:()=>stopped++,preventDefault:()=>prevented++}),blur:()=>listeners.blur(),advance:ms=>{now+=ms;for(const [id,t] of timers)if(t.at<=now){timers.delete(id);t.fn();}},get confirmed(){return confirmed;},get prevented(){return prevented;},get stopped(){return stopped;}};
}
check(()=>{const t=armedButton();t.click();assert.equal(t.confirmed,0);assert.equal(t.button.innerHTML,'Are you sure?');assert.equal(t.prevented,1);assert.equal(t.stopped,1);});
check(()=>{const t=armedButton();t.click();t.advance(449);t.click();assert.equal(t.confirmed,0);t.advance(1);t.click();assert.equal(t.confirmed,1);});
check(()=>{const t=armedButton();t.click();t.blur();assert.equal(t.button.innerHTML,'<svg>trash</svg>');t.advance(800);t.click();assert.equal(t.confirmed,0);});
check(()=>{const t=armedButton();t.click();t.advance(5000);assert.equal(t.button.innerHTML,'<svg>trash</svg>');t.click();assert.equal(t.confirmed,0);});
const fixture={adaptations:[{id:'a',sourceUrl:'https://example.invalid/source',adaptation:{hook:'authored'}},{id:'b',status:'done'}],library:[{id:'source'}],trash:[{id:'old'}]};
const state=structuredClone(fixture),seen=new Set(['a','b']);
const trash=helper('function trashAdaptations(', 'let ME =', {ME:state,SEEN:seen});
check(()=>{assert.equal(trash.trashAdaptations(a=>a.id==='missing'),0);assert.deepEqual(state,fixture);});
check(()=>{assert.equal(trash.trashAdaptations(a=>a.id==='a'),1);assert.deepEqual(state.adaptations,[fixture.adaptations[1]]);assert.deepEqual(state.library,fixture.library);assert.equal(state.trash[0].sourceUrl,fixture.adaptations[0].sourceUrl);assert.equal(state.trash[0].adaptation.hook,'authored');assert.ok(!Number.isNaN(Date.parse(state.trash[0].deletedAt)));assert.equal(seen.has('a'),false);assert.equal(seen.has('b'),true);});
function feedback(value, fail=false) {
  const fields={'fb-send':{disabled:false},'fb-msg':{value,focus(){this.focused=true;}},'fb-email':{value:'  qa@example.invalid  '},'fb-kind':{value:'idea'}};
  const calls=[];
  const context=helper('async function sendFeedback()', '// ---------- Lynx Media Group:', {
    document:{getElementById:id=>fields[id]},SB_UID:'owned-qa-id',SB_EMAIL:'fallback@example.invalid',ME:{name:'QA'},location:{pathname:'/'},
    flashMsg:(...args)=>calls.push(['error',...args]),
    sbFetch:async(path,options)=>{calls.push(['write',path,JSON.parse(options.body)]);if(fail)throw new Error('Offline');},
    mirrorToSheet:row=>calls.push(['mirror',row]),acknowledgeFeedback:row=>calls.push(['ack',row]),
  });
  return {run:()=>context.sendFeedback(),fields,calls};
}
let t=feedback('   ');await t.run();check(()=>{assert.equal(t.fields['fb-msg'].focused,true);assert.deepEqual(t.calls.map(c=>c[0]),['error']);});
t=feedback(' keep me ',true);await t.run();check(()=>{assert.equal(t.fields['fb-msg'].value,' keep me ');assert.equal(t.fields['fb-send'].disabled,false);assert.deepEqual(t.calls.map(c=>c[0]),['write','error']);});
t=feedback('  authored QA feedback  ');await t.run();check(()=>{assert.deepEqual(t.calls.map(c=>c[0]),['write','mirror','ack']);assert.equal(t.calls[0][1],'/rest/v1/lynxr_feedback');assert.equal(t.calls[0][2].creator_id,'owned-qa-id');assert.equal(t.calls[0][2].email,'qa@example.invalid');assert.equal(t.calls[0][2].message,'authored QA feedback');assert.equal(t.fields['fb-msg'].value,'');assert.equal(t.fields['fb-send'].disabled,false);});
t=feedback('x'.repeat(4100));await t.run();check(()=>assert.equal(t.calls[0][2].message.length,4000));
console.log(`PASS ${checks} actual-helper behavior checks (no network/provider calls)`);
