const {test}=require('node:test'),assert=require('node:assert/strict');
const {scope,gmailPrototype}=require('../../integrations/gmail/prototype.cjs');
function fixture(){const calls=[];let clock=0,release;const transport={fixture:true,exchange:async input=>{calls.push(['exchange',input]);return {fixture:true,id:'opaque-fixture-handle'};},messages:async input=>{calls.push(['read',input]);return [{fixture:true,id:'fixture-message',text:'Brand: Authored Gmail fixture'}];},revoke:async input=>{calls.push(['revoke',input]);}};const api=gmailPrototype({mode:'mock',transport,now:()=>clock,nonce:()=> 'authored-fixture-state-00000001'});return {api,calls,transport,set clock(v){clock=v;}};}
test('live Gmail and missing consent are unavailable; sign-in scopes cannot silently expand',()=>{
 assert.throws(()=>gmailPrototype({mode:'live',transport:{fixture:true},nonce:()=>''}),/unavailable/);const f=fixture();assert.throws(()=>f.api.begin({owner:'a',consent:false}),/consent/);const begin=f.api.begin({owner:'a',consent:true});assert.deepEqual(begin.scopes,[scope]);assert.equal(begin.mode,'mock');assert.equal(f.calls.length,0);
});
test('OAuth state is owner-bound, expiring and single use',async()=>{
 const f=fixture(),a=f.api.begin({owner:'a',consent:true});await assert.rejects(f.api.complete({owner:'b',state:a.state,code:'fixture-code'}));await assert.rejects(f.api.complete({owner:'a',state:a.state,code:'fixture-code'}));assert.equal(f.calls.length,0);
 const b=f.api.begin({owner:'a',consent:true});f.clock=300000;await assert.rejects(f.api.complete({owner:'a',state:b.state,code:'fixture-code'}));assert.equal(f.calls.length,0);
});
test('read consent, isolation, data deletion and revocation operate only on fixture memory',async()=>{
 const f=fixture(),b=f.api.begin({owner:'a',consent:true});await f.api.complete({owner:'a',state:b.state,code:'fixture-code'});
 await assert.rejects(f.api.read({owner:'a',confirmRead:false}));await assert.rejects(f.api.read({owner:'b',confirmRead:true}));
 const messages=await f.api.read({owner:'a',confirmRead:true});assert.equal(messages[0].sourceKind,'gmail_mock');assert.equal(f.api.status().rawMessagesRetained,1);assert.equal(f.api.deleteImportedData({owner:'a'}).rawMessagesDeleted,1);
 await f.api.read({owner:'a',confirmRead:true});assert.equal((await f.api.disconnect({owner:'a'})).rawMessagesDeleted,1);assert.equal(f.api.status().connected,false);assert.equal(f.calls.at(-1)[0],'revoke');await assert.rejects(f.api.read({owner:'a',confirmRead:true}));
});
test('disconnect during an in-flight read prevents message delivery or retention',async()=>{
 const f=fixture(),b=f.api.begin({owner:'a',consent:true});await f.api.complete({owner:'a',state:b.state,code:'fixture-code'});let release;f.transport.messages=()=>new Promise(resolve=>{release=resolve;});const reading=f.api.read({owner:'a',confirmRead:true});await f.api.disconnect({owner:'a'});release([{fixture:true,id:'late',text:'Late authored fixture'}]);await assert.rejects(reading,/disconnected/);assert.equal(f.api.status().rawMessagesRetained,0);
});

test('another owner cannot replace a pending or connected fixture mailbox',async()=>{
 const f=fixture(),b=f.api.begin({owner:'a',consent:true});assert.throws(()=>f.api.begin({owner:'b',consent:true}),/another account/);assert.throws(()=>f.api.deleteImportedData({owner:'b'}),/another account/);
 await f.api.complete({owner:'a',state:b.state,code:'fixture-code'});assert.throws(()=>f.api.begin({owner:'b',consent:true}),/another account/);assert.equal(f.api.status().connected,true);
});
test('raw-message deletion invalidates an in-flight fixture import without disconnecting',async()=>{
 const f=fixture(),b=f.api.begin({owner:'a',consent:true});await f.api.complete({owner:'a',state:b.state,code:'fixture-code'});let release;f.transport.messages=()=>new Promise(resolve=>{release=resolve;});const reading=f.api.read({owner:'a',confirmRead:true});f.api.deleteImportedData({owner:'a'});release([{fixture:true,id:'late',text:'Late authored fixture'}]);await assert.rejects(reading,/disconnected/);assert.equal(f.api.status().rawMessagesRetained,0);assert.equal(f.api.status().connected,true);
});
