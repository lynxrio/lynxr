const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {socialAdapters,permissions,uploadURL}=require('../../integrations/social/adapters.cjs'),P=require('../../shared/product');
function fixture(){
 let current='owner-a',clock=0,n=0;const calls=[],responses=[],bytes=new Uint8Array([0,1,2,3]),media={mime:'video/mp4',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),read:async()=>bytes};
 const transport={fixture:true,exchange:async({provider,scopes})=>({fixture:true,accountId:provider==='instagram'?'123456789':'open-id-fixture',handle:'fixture-handle',expires:1000000,scopes,professional:true}),revoke:async input=>{calls.push({revoke:input});},request:async input=>{calls.push(input);if(!responses.length)throw Error('Unexpected fixture request');const next=responses.shift();if(next instanceof Error)throw next;return typeof next==='function'?next(input):next;},upload:async input=>{calls.push({...input,bytes:'fictional bytes'});input.onProgress(2);input.onProgress(4);return {status:201};}};
 const api=socialAdapters({mode:'mock',transport,currentOwner:()=>current,nonce:()=>('fixture-state-'+(++n)).padEnd(40,'x'),now:()=>clock,instagramVersion:'v24.0',mediaOrigins:['https://media.example.invalid']});
 return {api,transport,calls,responses,media,set owner(v){current=v;},set clock(v){clock=v;},connect:async(provider='tiktok')=>{const b=api.begin({ownerId:'owner-a',provider,consent:true});return api.complete({ownerId:'owner-a',provider,state:b.state,code:'fixture-code'});}};
}
const init=()=>({error:{code:'ok'},data:{publish_id:'v_inbox_file~v2.123456789',upload_url:'https://open-upload.tiktokapis.com/video/?upload_id=fixture&upload_token=fictional'}});
const ttstatus=status=>({error:{code:'ok'},data:{status}});
test('shared browser/native capabilities keep all official APIs closed and profile linking optional',()=>{
 const context={URL};vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/product'),'utf8'),context);assert.equal(P.flags.LINKWALL_LIVE,false);
 for(const p of ['instagram','tiktok'])assert.deepEqual(JSON.parse(JSON.stringify(context.LynxrProduct.socialAvailability(p))),P.socialAvailability(p));
 const web=fs.readFileSync(require.resolve('../../creator.js'),'utf8'),due=web.match(/function linkWallDue\(\) \{[\s\S]*?\n\}/)[0];
 const roster={LINKWALL_LIVE:P.flags.LINKWALL_LIVE,ONBOARD_LIVE:true,MY_ROLES:{},AGENCY_STATE:'ready',AGENCY:{state:'accepted'},PROFILES:[],linkWallStep:()=> 'instagram'};vm.runInNewContext(due+'; result=linkWallDue();',roster);assert.equal(roster.result,false,'Accepted roster creator without profiles must still create');
 for(const c of Object.values(P.socialCapabilities))assert.equal(c.enabled,false);
 assert.throws(()=>socialAdapters({mode:'live',transport:{fixture:true},currentOwner:()=>'',nonce:()=>''}),/unavailable/);
});
test('OAuth is separate consent, scoped by provider, owner-bound, single-use and expiring',async()=>{
 const f=fixture();assert.throws(()=>f.api.begin({ownerId:'owner-a',provider:'tiktok',consent:false}),/consent/);const b=f.api.begin({ownerId:'owner-a',provider:'tiktok',consent:true});assert.deepEqual(b.scopes,permissions.tiktok);
 f.owner='other';await assert.rejects(f.api.complete({ownerId:'owner-a',provider:'tiktok',state:b.state,code:'fixture'}),/account changed/);f.owner='owner-a';f.clock=300000;await assert.rejects(f.api.complete({ownerId:'owner-a',provider:'tiktok',state:b.state,code:'fixture'}),/Expired/);
 const c=f.api.begin({ownerId:'owner-a',provider:'instagram',consent:true});assert.deepEqual(c.scopes,permissions.instagram);await f.api.complete({ownerId:'owner-a',provider:'instagram',state:c.state,code:'fixture'});await assert.rejects(f.api.complete({ownerId:'owner-a',provider:'instagram',state:c.state,code:'fixture'}),/Expired/);
});
test('missing grants, nonprofessional and expired accounts refuse media requests',async()=>{
 for(const patch of [{scopes:[]},{professional:false},{expires:0},{accountId:'..'}]){const f=fixture(),exchange=f.transport.exchange;f.transport.exchange=async input=>({...await exchange(input),...patch});await assert.rejects(f.connect('instagram'));assert.equal(f.calls.length,0);}
 const f=fixture();await f.connect();f.clock=1000000;await assert.rejects(f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:f.media,consent:true}),/Reconnect/);assert.equal(f.calls.length,0);
});
test('TikTok inbox transfer uses approved host/range, byte progress and processing/inbox states, never invents a public post',async()=>{
 const f=fixture();await f.connect();f.responses.push(init());const progress=[];const result=await f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:f.media,consent:true,onProgress:p=>progress.push(p)});
 assert.equal(result.state,'processing');assert.equal(result.published,false);assert.equal(f.calls[0].url,'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/');assert.deepEqual(f.calls[0].body.source_info,{source:'FILE_UPLOAD',video_size:4,chunk_size:4,total_chunk_count:1});assert.equal(f.calls[1].headers['Content-Range'],'bytes 0-3/4');assert.equal(f.calls[1].headers.Authorization,undefined);assert.equal(f.calls[1].redirect,'error');assert.equal(f.calls[1].credentials,'omit');assert.deepEqual(progress,[{transferredBytes:2,totalBytes:4},{transferredBytes:4,totalBytes:4}]);
 f.responses.push(ttstatus('SEND_TO_USER_INBOX'));assert.equal((await f.api.status({ownerId:'owner-a',id:'upload-a'})).state,'awaiting_creator');f.responses.push(ttstatus('PUBLISH_COMPLETE'));assert.equal((await f.api.status({ownerId:'owner-a',id:'upload-a'})).published,false);
 f.responses.push({error:{code:'ok'},data:{status:'PUBLISH_COMPLETE',publicaly_available_post_id:['9000000000000000001']}});assert.equal((await f.api.status({ownerId:'owner-a',id:'upload-a'})).published,true);
 assert.doesNotMatch(JSON.stringify(result),/upload_token|credentialRef|videoURL/);
});
test('upload URLs reject credential/redirect/path/host confusion; digest and size are checked before initiation',async()=>{
 for(const u of ['http://open-upload.tiktokapis.com/video/','https://open-upload.tiktokapis.com.evil.invalid/video/','https://x@open-upload.tiktokapis.com/video/','https://open-upload.tiktokapis.com/video/#x','https://open-upload.tiktokapis.com/other/','https://127.0.0.1/video/'])assert.throws(()=>uploadURL(u));
 const f=fixture();await f.connect();for(const patch of [{size:64*1024*1024+1},{mime:'video/quicktime'}])await assert.rejects(f.api.uploadTikTok({ownerId:'owner-a',id:'upload-'+patch.size,media:{...f.media,...patch},consent:true}));
 await assert.rejects(f.api.uploadTikTok({ownerId:'owner-a',id:'changed',media:{...f.media,read:async()=>new Uint8Array([4,3,2,1])},consent:true}),/uncertain/);assert.equal(f.calls.length,0);
});
test('ambiguous upload never silently initializes again and foreign owners cannot read receipts',async()=>{
 const f=fixture();await f.connect();f.responses.push(Error('URL with secret must never escape'));await assert.rejects(f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:f.media,consent:true}),e=>/uncertain/.test(e.message)&&!/secret/.test(e.message));
 assert.equal((await f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:f.media,consent:true})).state,'unknown');assert.equal(f.calls.length,1);
 await assert.rejects(f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:{...f.media,sha256:'0'.repeat(64)},consent:true}),/identity conflict/);
 f.owner='other';assert.throws(()=>f.api.receipt({ownerId:'owner-a',id:'upload-a'}),/account changed/);assert.throws(()=>f.api.receipt({ownerId:'other',id:'upload-a'}),/another account/);
});
test('Instagram prepares a hosted Reel but publishes only a ready container after distinct confirmation',async()=>{
 const f=fixture();await f.connect('instagram');f.responses.push({id:'777'});
 const input={ownerId:'owner-a',id:'ig-a',videoURL:'https://media.example.invalid/reel.mp4',caption:'Fictional fixture',consent:true,hostingConsent:true};assert.equal((await f.api.prepareInstagram(input)).state,'processing');assert.equal(f.calls[0].url,'https://graph.instagram.com/v24.0/123456789/media');assert.deepEqual(f.calls[0].body,{media_type:'REELS',video_url:input.videoURL,caption:input.caption});
 await assert.rejects(f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:true}),/ready/);f.responses.push({status_code:'FINISHED'});assert.equal((await f.api.status({ownerId:'owner-a',id:'ig-a'})).published,false);
 await assert.rejects(f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:false}),/Confirm/);f.responses.push({id:'888'});const published=await f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:true});assert.equal(published.state,'published');assert.equal(published.mediaId,'888');assert.deepEqual(f.calls.at(-1).body,{creation_id:'777'});assert.equal((await f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:true})).published,true);assert.equal(f.calls.length,3);
});
test('Instagram missing hosting consent, unapproved origins and public-network mistakes stop before any request',async()=>{
 const f=fixture();await f.connect('instagram');const base={ownerId:'owner-a',id:'ig-a',videoURL:'https://media.example.invalid/reel.mp4',consent:true,hostingConsent:true};
 for(const patch of [{hostingConsent:false},{videoURL:'http://media.example.invalid/reel.mp4'},{videoURL:'https://127.0.0.1/reel.mp4'},{videoURL:'https://other.invalid/reel.mp4'}])await assert.rejects(f.api.prepareInstagram({...base,...patch}));assert.equal(f.calls.length,0);
});
test('Instagram numeric JSON IDs cannot be coerced into rounded container or publication receipts',async()=>{
 const input={ownerId:'owner-a',id:'ig-a',videoURL:'https://media.example.invalid/reel.mp4',consent:true,hostingConsent:true};
 const invalid=fixture();await invalid.connect('instagram');invalid.responses.push({id:9000000000000000001});
 await assert.rejects(invalid.api.prepareInstagram(input),/uncertain/);assert.equal(invalid.api.receipt(input).published,false);
 const f=fixture();await f.connect('instagram');f.responses.push({id:'777'});await f.api.prepareInstagram(input);f.responses.push({status_code:'FINISHED'});await f.api.status(input);f.responses.push({id:9000000000000000001});
 await assert.rejects(f.api.publishInstagram({...input,confirmPublish:true}),/not confirmed/);assert.equal(f.api.receipt(input).state,'publish_unknown');assert.equal(f.api.receipt(input).published,false);
});
test('a lost Instagram publish response stays uncertain and cannot auto-publish again, even after FINISHED',async()=>{
 const f=fixture();await f.connect('instagram');f.responses.push({id:'777'});await f.api.prepareInstagram({ownerId:'owner-a',id:'ig-a',videoURL:'https://media.example.invalid/reel.mp4',consent:true,hostingConsent:true});f.responses.push({status_code:'FINISHED'});await f.api.status({ownerId:'owner-a',id:'ig-a'});f.responses.push(Error('private provider failure'));await assert.rejects(f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:true}),/not confirmed/);f.responses.push({status_code:'FINISHED'});await f.api.status({ownerId:'owner-a',id:'ig-a'});await assert.rejects(f.api.publishInstagram({ownerId:'owner-a',id:'ig-a',confirmPublish:true}),/uncertain/);assert.equal(f.calls.filter(x=>x.url?.endsWith('/media_publish')).length,1);
});
test('disconnect during transfer clears authorization and rejects late outcomes while retaining an uncertain receipt',async()=>{
 const f=fixture();await f.connect();f.responses.push(init());let release;f.transport.upload=()=>new Promise(resolve=>{release=resolve;});const uploading=f.api.uploadTikTok({ownerId:'owner-a',id:'upload-a',media:f.media,consent:true});
 while(!release)await new Promise(resolve=>setImmediate(resolve));await f.api.disconnect({ownerId:'owner-a',provider:'tiktok'});release({status:201});await assert.rejects(uploading,/uncertain/);assert.equal(f.api.receipt({ownerId:'owner-a',id:'upload-a'}).state,'unknown');assert.equal(f.api.connection({ownerId:'owner-a',provider:'tiktok'}).connected,false);
});
