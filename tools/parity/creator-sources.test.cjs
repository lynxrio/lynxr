const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const S=require('../../shared/creator-sources');
const now='2026-12-21T00:00:00Z',url='https://www.instagram.com/reel/FixtureABC1/';
test('saving references creates no job and deduplicates retries without changing existing data',()=>{
 const base={custom:'keep',adaptations:[{id:'existing'}]};
 const first=S.addSource(base,{id:'first',url},now);assert.equal(first.created,true);assert.equal(base.library,undefined);assert.equal(first.data.custom,'keep');assert.deepEqual(first.data.adaptations,base.adaptations);
 const retry=S.addSource(first.data,{id:'retry',url:url+'?utm_source=test'},now);assert.equal(retry.created,false);assert.equal(retry.id,'first');assert.equal(retry.data.library.length,1);
 assert.throws(()=>S.addSource(first.data,{id:'first',url:'https://www.instagram.com/reel/FixtureABC2/'},now));
});
test('source actions persist only for owner-library records and reject unknown state versions',()=>{
 const base=S.addSource({}, {id:'owned',url},now).data;
 const saved=S.setSourceState(base,'owned','saved',now);assert.equal(S.sourceState(saved,'owned'),'saved');assert.equal(S.sourceState(base,'owned'),null);
 const dismissed=S.setSourceState(saved,'owned','dismissed',now);assert.equal(S.sourceState(dismissed,'owned'),'dismissed');assert.equal(S.sourceState(S.setSourceState(dismissed,'owned',null,now),'owned'),null);
 assert.throws(()=>S.setSourceState(base,'foreign','saved',now));assert.throws(()=>S.setSourceState(base,'owned','fake',now));assert.throws(()=>S.sourceState({sourceStates:{version:2}},'owned'));
 for(const bad of ['https://foreign.invalid/','file:///tmp/a'])assert.throws(()=>S.addSource({}, {id:'x',url:bad},now));
});
test('source contract runs in browser without duplicating product rules',()=>{
 const b={URL};vm.createContext(b);for(const file of ['product','creator-sources'])vm.runInContext(fs.readFileSync(require.resolve('../../shared/'+file),'utf8'),b);
 assert.deepEqual(JSON.parse(JSON.stringify(b.LynxrCreatorSources.addSource({}, {id:'x',url},now))),S.addSource({}, {id:'x',url},now));
});
