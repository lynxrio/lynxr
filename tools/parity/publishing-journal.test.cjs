const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {publishingJournal,specification,LEASE_MS}=require('../../integrations/social/journal.cjs');
const {socialAdapters}=require('../../integrations/social/adapters.cjs');
const O='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',ID='33333333-3333-4333-8333-333333333333';
const sha=value=>createHash('sha256').update(value).digest('hex');
const bytes=Uint8Array.from([0,1,2,3]),caption='private fixture caption';
function operation(provider='tiktok',id=ID){return {id,provider,accountId:provider==='instagram'?'12345':'fixture-open-id',media:{exportId:'44444444-4444-4444-8444-444444444444',sha256:sha(bytes),size:4,mime:'video/mp4',width:1080,height:1920,duration:3},captionSha256:sha(provider==='instagram'?caption:'')};}
function fixture(t,directory,options={}) {
  if(!directory){directory=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'lynxr-publish-test-'));fs.chmodSync(directory,0o700);t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));}
  let current=O,clock=1000000,api,nonce=0;
  const calls=[],responses=[],f={directory,calls,responses,payload:null,upload:null};
  const transport={fixture:true,
    exchange:async({provider,scopes})=>({fixture:true,accountId:provider==='instagram'?'12345':'fixture-open-id',handle:'credential-reference-fixture',expires:1e12,scopes,professional:true}),
    revoke:async()=>{},
    request:async input=>{calls.push(input);if(responses.length){const r=responses.shift();if(r instanceof Error)throw r;return typeof r==='function'?r(input):r;}
      if(input.url.endsWith('/inbox/video/init/'))return {error:{code:'ok'},data:{publish_id:'v_inbox_file~v2.fixture',upload_url:'https://open-upload.tiktokapis.com/video/?upload_token=secret-fixture'}};
      if(input.url.endsWith('/status/fetch/'))return {error:{code:'ok'},data:{status:'SEND_TO_USER_INBOX'}};
      if(input.url.endsWith('/media'))return {id:'777'};
      if(input.url.includes('fields=status_code'))return {status_code:'FINISHED'};
      if(input.url.endsWith('/media_publish'))return {id:'888'};
      throw Error('Unexpected fixture request');
    },
    upload:async input=>{calls.push(input);if(f.upload)return f.upload(input);return {status:201};},
  };
  const q=publishingJournal({mode:'mock',directory,currentOwner:()=>current,now:()=>clock,
    makeAdapter:hooks=>(api=socialAdapters({...hooks,mode:'mock',transport,nonce:()=>('fixture-state-'+(++nonce)).padEnd(40,'x'),now:()=>clock,instagramVersion:'v24.0',mediaOrigins:['https://media.example.invalid']})),
    resolveMedia:async({spec})=>f.payload?f.payload(spec):({...{media:spec.media,read:async()=>bytes,caption:spec.provider==='instagram'?caption:'',videoURL:'https://media.example.invalid/video.mp4?signature=secret-fixture'}}),
    ...options,
  });
  t.after(()=>{try{q.close();}catch{}});
  Object.assign(f,{q,api,transport,advance:(ms=60000)=>{clock+=ms;},setOwner:v=>{current=v;},connect:async(provider='tiktok')=>{const a=api.begin({ownerId:current,provider,consent:true});await api.complete({ownerId:current,provider,state:a.state,code:'fixture-code'});},queue:(provider='tiktok',id=ID)=>{q.enqueue({ownerId:current,spec:operation(provider,id)});return q.confirm({ownerId:current,id,sendConsent:true,rightsConsent:true,hostingConsent:provider==='instagram'});}});
  return f;
}
test('journal refuses live mode and persists no arbitrary fields, grants, URLs or captions',async t=>{
  assert.throws(()=>publishingJournal({mode:'live'}),/unavailable/);
  const f=fixture(t);await f.connect('instagram');
  assert.throws(()=>f.q.enqueue({ownerId:O,spec:{...operation(),token:'must-not-persist'}}),/metadata/);
  f.queue('instagram');await f.q.send({ownerId:O,id:ID});
  const disk=fs.readFileSync(path.join(f.directory,'publishing.sqlite')).toString('utf8');
  assert.doesNotMatch(disk,/private fixture caption|secret-fixture|credential-reference|https:|upload_token|signature=/);
  assert.equal(fs.statSync(f.directory).mode&0o777,0o700);assert.equal(fs.statSync(path.join(f.directory,'publishing.sqlite')).mode&0o777,0o600);
  assert.equal(f.q.receipt({ownerId:O,id:ID}).mode,'mock');
});
test('exact operation identity survives reopening and rejects media or account substitution',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});f.q.close();
  const g=fixture(t,f.directory);await g.connect();
  assert.equal(g.q.enqueue({ownerId:O,spec:operation()}).state,'processing');
  for(const changed of [{...operation(),accountId:'other-account'},{...operation(),media:{...operation().media,sha256:'0'.repeat(64)}}])assert.throws(()=>g.q.enqueue({ownerId:O,spec:changed}),/identity conflict/);
  await assert.rejects(g.q.send({ownerId:O,id:ID}),/cannot be sent again/);assert.equal(g.calls.length,0);
  g.advance();assert.equal((await g.q.poll({ownerId:O,id:ID})).state,'awaiting_creator');assert.equal(g.calls.length,1);
});
test('no sending, hosting or publication occurs without separate owner confirmations',async t=>{
  const f=fixture(t);await f.connect('instagram');f.q.enqueue({ownerId:O,spec:operation('instagram')});
  await assert.rejects(f.q.send({ownerId:O,id:ID}),/cannot be sent/);
  for(const consent of [{sendConsent:true},{sendConsent:true,rightsConsent:true},{sendConsent:false,rightsConsent:true,hostingConsent:true}])assert.throws(()=>f.q.confirm({ownerId:O,id:ID,...consent}),/consent/);
  assert.equal(f.calls.length,0);f.q.confirm({ownerId:O,id:ID,sendConsent:true,rightsConsent:true,hostingConsent:true});
  assert.equal((await f.q.send({ownerId:O,id:ID})).state,'processing');
  await assert.rejects(f.q.publish({ownerId:O,id:ID,confirmPublish:true}),/cannot be sent/);
  f.advance();assert.equal((await f.q.poll({ownerId:O,id:ID})).state,'ready_to_publish');
  assert.throws(()=>f.q.publish({ownerId:O,id:ID,confirmPublish:false}),/final.*confirmation/);
  assert.equal((await f.q.publish({ownerId:O,id:ID,confirmPublish:true})).published,true);
  assert.equal(f.calls.filter(c=>c.url.endsWith('/media_publish')).length,1);
  assert.equal(f.q.receipt({ownerId:O,id:ID}).publishConsentAt,1060000);
});
test('payload and caption digests are checked before any provider request',async t=>{
  for(const kind of ['media','caption']){
    const f=fixture(t);await f.connect('instagram');f.queue('instagram');
    f.payload=async spec=>({media:kind==='media'?{...spec.media,sha256:'0'.repeat(64)}:spec.media,caption:kind==='caption'?'changed':caption,videoURL:'https://media.example.invalid/video.mp4'});
    const result=await f.q.send({ownerId:O,id:ID});assert.equal(result.state,'failed');assert.equal(result.errorCode,'media_or_connection_unavailable');assert.equal(f.calls.length,0);
  }
});
test('atomic SQLite claims block a second worker while the first is transferring',async t=>{
  const f=fixture(t);await f.connect();f.queue();let release;
  f.upload=()=>new Promise(r=>{release=r;});const pending=f.q.send({ownerId:O,id:ID});
  while(!release)await new Promise(setImmediate);
  const g=fixture(t,f.directory);await g.connect();
  await assert.rejects(g.q.send({ownerId:O,id:ID}),/claimed/);assert.equal(g.calls.length,0);
  assert.throws(()=>g.q.eraseOwnerHistory({ownerId:O,confirmForget:true}),/active worker/);
  release({status:201});assert.equal((await pending).state,'processing');assert.equal(f.calls.filter(c=>c.url?.endsWith('/init/')).length,1);
});
test('interrupted worker is fenced and recovered as uncertain, never reinitialized',async t=>{
  const f=fixture(t);await f.connect();f.queue();let release;
  f.upload=()=>new Promise(r=>{release=r;});const pending=f.q.send({ownerId:O,id:ID});
  while(!release)await new Promise(setImmediate);
  const g=fixture(t,f.directory);await g.connect();g.advance(LEASE_MS+1);
  assert.equal(g.q.recover({ownerId:O}),1);assert.equal(g.q.receipt({ownerId:O,id:ID}).state,'unknown');
  release({status:201});await assert.rejects(pending,/claim expired/);
  // Both workers' clocks must progress; the lease token, not a process-local lock, fences late results.
  assert.equal(g.q.receipt({ownerId:O,id:ID}).state,'unknown');await assert.rejects(g.q.send({ownerId:O,id:ID}),/cannot be sent/);
  g.advance();assert.equal((await g.q.poll({ownerId:O,id:ID})).state,'awaiting_creator');
  assert.equal(g.calls.length,1);assert.equal(g.calls[0].body.publish_id,'v_inbox_file~v2.fixture');
});
test('lost init response has no remote receipt and is never automatically retried',async t=>{
  const f=fixture(t);await f.connect();f.queue();f.responses.push(Error('secret raw provider URL'));
  assert.equal((await f.q.send({ownerId:O,id:ID})).state,'unknown');
  await assert.rejects(f.q.send({ownerId:O,id:ID}),/cannot be sent/);f.advance();await assert.rejects(f.q.poll({ownerId:O,id:ID}),/cannot be sent/);
  assert.equal(f.calls.length,1);assert.doesNotMatch(JSON.stringify(f.q.events({ownerId:O,id:ID})),/secret|URL/);
});
test('lost Instagram publication remains uncertain across restart and FINISHED status',async t=>{
  const f=fixture(t);await f.connect('instagram');f.queue('instagram');await f.q.send({ownerId:O,id:ID});f.advance();await f.q.poll({ownerId:O,id:ID});
  f.responses.push(Error('publish response lost'));assert.equal((await f.q.publish({ownerId:O,id:ID,confirmPublish:true})).state,'publish_unknown');f.q.close();
  const g=fixture(t,f.directory);await g.connect('instagram');g.advance(120000);
  assert.equal((await g.q.poll({ownerId:O,id:ID})).state,'publish_unknown');
  await assert.rejects(g.q.publish({ownerId:O,id:ID,confirmPublish:true}),/cannot be sent/);
  assert.equal(g.calls.filter(c=>c.url.endsWith('/media_publish')).length,0);
});
test('status retries use persisted exponential backoff and stop after ten failures',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});
  await assert.rejects(f.q.poll({ownerId:O,id:ID}),/next status/);f.advance();
  for(let i=1;i<=10;i++){
    f.responses.push(Error('network failure'));const result=await f.q.poll({ownerId:O,id:ID});assert.equal(result.state,'processing');assert.equal(result.pollFailures,i);
    assert.equal(result.errorCode,'status_unavailable');if(i<10){await assert.rejects(f.q.poll({ownerId:O,id:ID}),/next status/);f.advance(Math.min(900000,60000*2**(i-1)));}
  }
  f.advance(900000);await assert.rejects(f.q.poll({ownerId:O,id:ID}),/retries exhausted/);
  assert.equal(f.calls.filter(c=>c.url?.endsWith('/status/fetch/')).length,10);
});
test('successful but unresolved status checks also have a durable total budget',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});
  for(let i=0;i<120;i++){f.advance();assert.equal((await f.q.poll({ownerId:O,id:ID})).state,'awaiting_creator');}
  f.advance();await assert.rejects(f.q.poll({ownerId:O,id:ID}),/retries exhausted/);assert.equal(f.q.receipt({ownerId:O,id:ID}).pollAttempts,120);
});
test('foreign owners cannot read, confirm, cancel, recover or erase original history',async t=>{
  const f=fixture(t);await f.connect();f.queue();f.setOwner(B);
  for(const action of [()=>f.q.receipt({ownerId:O,id:ID}),()=>f.q.history({ownerId:O}),()=>f.q.events({ownerId:O,id:ID}),()=>f.q.confirm({ownerId:O,id:ID,sendConsent:true,rightsConsent:true}),()=>f.q.recover({ownerId:O}),()=>f.q.cancel({ownerId:O,id:ID}),()=>f.q.eraseOwnerHistory({ownerId:O,confirmForget:true})])assert.throws(action,/account changed/);
  assert.throws(()=>f.q.receipt({ownerId:B,id:ID}),/missing or belongs/);assert.deepEqual(f.q.history({ownerId:B}),[]);
});
test('owner switch during media resolution stops before dispatch and preserves an honest failure',async t=>{
  const f=fixture(t);await f.connect();f.queue();f.payload=async spec=>{f.setOwner(B);return {media:spec.media,caption:'',read:async()=>bytes};};
  await assert.rejects(f.q.send({ownerId:O,id:ID}),/account changed/);assert.equal(f.calls.length,0);f.setOwner(O);
  assert.equal(f.q.receipt({ownerId:O,id:ID}).state,'failed');
});
test('connection replacement and disconnect block recovered operations',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});
  await f.api.disconnect({ownerId:O,provider:'tiktok'});f.advance();
  await assert.rejects(f.q.poll({ownerId:O,id:ID}),/Reconnect/);assert.equal(f.q.receipt({ownerId:O,id:ID}).state,'processing');
  const exchange=f.transport.exchange;f.transport.exchange=async args=>({...await exchange(args),accountId:'replacement-account'});await f.connect();
  await assert.rejects(f.q.poll({ownerId:O,id:ID}),/original account/);
});
test('status backoff survives process reopen rather than resetting the retry window',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});f.advance();f.responses.push(Error('retry later'));
  const first=await f.q.poll({ownerId:O,id:ID});assert.equal(first.nextPollAt,1120000);f.q.close();
  const g=fixture(t,f.directory);await g.connect();g.advance();await assert.rejects(g.q.poll({ownerId:O,id:ID}),/next status/);assert.equal(g.calls.length,0);
  g.advance();assert.equal((await g.q.poll({ownerId:O,id:ID})).pollFailures,0);
});
test('restored public-post IDs never round an unsafe JSON int64 into false evidence',async t=>{
  const f=fixture(t);await f.connect();f.queue();await f.q.send({ownerId:O,id:ID});f.advance();
  f.responses.push({error:{code:'ok'},data:{status:'PUBLISH_COMPLETE',publicaly_available_post_id:[9000000000000000001]}});
  assert.equal((await f.q.poll({ownerId:O,id:ID})).published,false);f.advance();
  f.responses.push({error:{code:'ok'},data:{status:'PUBLISH_COMPLETE',publicaly_available_post_id:['9000000000000000001']}});
  assert.equal((await f.q.poll({ownerId:O,id:ID})).published,true);
});
test('disconnect during transfer retains uncertainty without accepting a late successful upload',async t=>{
  const f=fixture(t);await f.connect();f.queue();let release;
  f.upload=()=>new Promise(r=>{release=r;});const pending=f.q.send({ownerId:O,id:ID});while(!release)await new Promise(setImmediate);
  await f.api.disconnect({ownerId:O,provider:'tiktok'});release({status:201});assert.equal((await pending).state,'unknown');
  assert.equal(f.q.events({ownerId:O,id:ID}).at(-1).code,'provider_uncertain');
});
test('explicit local erasure is owner-scoped and does not imply remote deletion',async t=>{
  const f=fixture(t);await f.connect();f.queue();assert.equal(f.q.cancel({ownerId:O,id:ID}).state,'cancelled');
  assert.throws(()=>f.q.eraseOwnerHistory({ownerId:O,confirmForget:false}),/does not delete remote/);
  f.setOwner(B);await f.connect();f.queue();f.setOwner(O);
  assert.equal(f.q.eraseOwnerHistory({ownerId:O,confirmForget:true}),1);assert.deepEqual(f.q.history({ownerId:O}),[]);
  f.setOwner(B);assert.equal(f.q.history({ownerId:B}).length,1);assert.equal(f.calls.length,0);
});
test('private journal rejects symlink paths and non-private directories',t=>{
  const parent=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'lynxr-journal-path-'));t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
  const actual=path.join(parent,'actual');fs.mkdirSync(actual,{mode:0o700});const link=path.join(parent,'link');fs.symlinkSync(actual,link);
  for(const directory of [link,(()=>{const p=path.join(parent,'shared');fs.mkdirSync(p,{mode:0o755});return p;})()])assert.throws(()=>fixture(t,directory),/symlink|private/);
});
test('restore rejects malformed, foreign-account and secret-bearing receipts before polling',async t=>{
  const f=fixture(t);await f.connect('instagram');
  const base={version:1,id:ID,owner:O,provider:'instagram',accountId:'12345',state:'processing',remoteId:'777',mediaId:null,transferredBytes:0,totalBytes:null,sha256:null};
  for(const patch of [{accountId:'54321'},{remoteId:'..'},{state:'published'},{url:'https://must-not-store.invalid/'},{totalBytes:Infinity}])assert.throws(()=>f.api.restore({...base,...patch}),/receipt/);
  assert.equal(f.calls.length,0);
});
test('an actual process exit after receipt checkpoint recovers from disk without a second init',async t=>{
  const f=fixture(t);f.q.close();
  const source=`
    const {publishingJournal}=require(${JSON.stringify(require.resolve('../../integrations/social/journal.cjs'))});
    const {socialAdapters}=require(${JSON.stringify(require.resolve('../../integrations/social/adapters.cjs'))});
    const owner=${JSON.stringify(O)},spec=${JSON.stringify(operation())};let api;
    const q=publishingJournal({mode:'mock',directory:${JSON.stringify(f.directory)},currentOwner:()=>owner,now:()=>1000000,
      resolveMedia:async()=>({media:spec.media,caption:'',read:async()=>Uint8Array.from([0,1,2,3])}),
      makeAdapter:hooks=>(api=socialAdapters({...hooks,mode:'mock',nonce:()=> 'x'.repeat(40),now:()=>1000000,
        transport:{fixture:true,exchange:async()=>({fixture:true,accountId:'fixture-open-id',handle:'fixture-credential',expires:1e12,scopes:['video.upload']}),
          request:async()=>({error:{code:'ok'},data:{publish_id:'v_inbox_file~v2.crash',upload_url:'https://open-upload.tiktokapis.com/video/?upload_token=never-persist'}}),
          upload:async()=>process.exit(86)}}))});
    (async()=>{const a=api.begin({ownerId:owner,provider:'tiktok',consent:true});await api.complete({ownerId:owner,provider:'tiktok',state:a.state,code:'fixture'});
      q.enqueue({ownerId:owner,spec});q.confirm({ownerId:owner,id:spec.id,sendConsent:true,rightsConsent:true});await q.send({ownerId:owner,id:spec.id});})();`;
  const child=spawnSync(process.execPath,['--no-warnings','-e',source],{encoding:'utf8',timeout:20000});assert.equal(child.status,86,child.stderr);
  const g=fixture(t,f.directory);await g.connect();g.advance(LEASE_MS+1);assert.equal(g.q.recover({ownerId:O}),1);assert.equal(g.q.receipt({ownerId:O,id:ID}).state,'unknown');g.advance();
  assert.equal((await g.q.poll({ownerId:O,id:ID})).state,'awaiting_creator');assert.equal(g.calls.length,1);assert.equal(g.calls[0].body.publish_id,'v_inbox_file~v2.crash');
  assert.doesNotMatch(fs.readFileSync(path.join(f.directory,'publishing.sqlite')).toString(),/never-persist|fixture-credential/);
});
test('an actual process exit during Instagram publication cannot cause a duplicate after recovery',async t=>{
  const f=fixture(t);f.q.close();
  const source=`
    const {publishingJournal}=require(${JSON.stringify(require.resolve('../../integrations/social/journal.cjs'))});
    const {socialAdapters}=require(${JSON.stringify(require.resolve('../../integrations/social/adapters.cjs'))});
    const owner=${JSON.stringify(O)},spec=${JSON.stringify(operation('instagram'))};let api,clock=1000000;
    const q=publishingJournal({mode:'mock',directory:${JSON.stringify(f.directory)},currentOwner:()=>owner,now:()=>clock,
      resolveMedia:async()=>({media:spec.media,caption:${JSON.stringify(caption)},videoURL:'https://media.example.invalid/video.mp4?signature=not-persisted'}),
      makeAdapter:hooks=>(api=socialAdapters({...hooks,mode:'mock',nonce:()=> 'x'.repeat(40),now:()=>clock,instagramVersion:'v24.0',mediaOrigins:['https://media.example.invalid'],
        transport:{fixture:true,exchange:async()=>({fixture:true,accountId:'12345',handle:'fixture-credential',expires:1e12,scopes:['instagram_business_basic','instagram_business_content_publish'],professional:true}),
          request:async input=>{if(input.url.endsWith('/media'))return {id:'777'};if(input.url.includes('fields=status_code'))return {status_code:'FINISHED'};if(input.url.endsWith('/media_publish'))process.exit(87);throw Error('Unexpected fixture call');}}}))});
    (async()=>{const a=api.begin({ownerId:owner,provider:'instagram',consent:true});await api.complete({ownerId:owner,provider:'instagram',state:a.state,code:'fixture'});
      q.enqueue({ownerId:owner,spec});q.confirm({ownerId:owner,id:spec.id,sendConsent:true,rightsConsent:true,hostingConsent:true});await q.send({ownerId:owner,id:spec.id});
      clock+=60000;await q.poll({ownerId:owner,id:spec.id});await q.publish({ownerId:owner,id:spec.id,confirmPublish:true});})();`;
  const child=spawnSync(process.execPath,['--no-warnings','-e',source],{encoding:'utf8',timeout:20000});assert.equal(child.status,87,child.stderr);
  const g=fixture(t,f.directory);await g.connect('instagram');g.advance(LEASE_MS+60001);assert.equal(g.q.recover({ownerId:O}),1);assert.equal(g.q.receipt({ownerId:O,id:ID}).state,'publish_unknown');g.advance();
  assert.equal((await g.q.poll({ownerId:O,id:ID})).state,'publish_unknown');await assert.rejects(g.q.publish({ownerId:O,id:ID,confirmPublish:true}),/cannot be sent/);
  assert.equal(g.calls.length,1);assert.match(g.calls[0].url,/fields=status_code/);
});
