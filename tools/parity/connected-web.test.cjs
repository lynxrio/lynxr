const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../../creator.js'),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
function context(){
 const calls=[],c=vm.createContext({URL,SB_UID:'owner-a',SB_TOKEN:'fixture-bearer',SB_URL:'https://backend.invalid',loadSession:()=>({user:{id:c.SB_UID}}),assertCreatorOwner:owner=>{if(owner!==c.SB_UID)throw Error('changed');},fetch:async(url,init)=>{calls.push({url,init});return Response.json({ok:true,cached:false});}});
 vm.runInContext(section('async function displayInsightsAction','function connectedEvidenceHtml'),c);return {c,calls};
}
test('actual web Display action pins owner, sends narrow input and retains only explicit outcomes',async()=>{
 const {c,calls}=context();const result=await c.displayInsightsAction('sync','tiktok','fixture.creator');
 assert.equal(result.ok,true);assert.equal(result.cached,false);assert.equal(calls[0].init.redirect,'error');assert.deepEqual(JSON.parse(calls[0].init.body),{action:'sync',platform:'tiktok',handle:'fixture.creator'});
 assert.equal((await c.displayInsightsAction('publish','tiktok','fixture.creator')).ok,false);assert.equal(calls.length,1);
 c.fetch=async()=>Response.json({ok:true,localRemoved:true,remoteRevocation:'unconfirmed',token:'MUST_NOT_FORWARD'});
 assert.equal(JSON.stringify(await c.displayInsightsAction('disconnect','tiktok','fixture.creator')),JSON.stringify({ok:true,remoteRevocation:'unconfirmed'}));
});
test('an account switch while a web provider response is in flight refuses the late outcome',async()=>{
 const {c}=context();c.fetch=async()=>{c.SB_UID='owner-b';return Response.json({ok:true,cached:false});};
 assert.equal((await c.displayInsightsAction('sync','tiktok','fixture.creator')).ok,false);
});
test('forged connected query never becomes authorization evidence',async()=>{
 const c=vm.createContext({URL,URLSearchParams,INSIGHTS_APP_LIVE:true,SB_UID:'owner-a',PLAT_NAME:{tiktok:'TikTok'},INSIGHTS_RETURN_TEXT:{failed:['Failed','bad']},INSIGHTS_ME:{connected:[]},location:{href:'https://lynxr.io/?insights=connected&platform=tiktok',search:'?insights=connected&platform=tiktok'},loadSession:()=>({user:{id:'owner-a'}}),history:{replaceState(){}},go(){},paintInsightsCard(){},refreshInsights:async()=>true});
 const start=source.indexOf('async function takeInsightsReturn()');const end=source.indexOf('\n}',start)+2;vm.runInContext(source.slice(start,end),c);
 await c.takeInsightsReturn();assert.equal(c.INSIGHTS_NOTE.tone,'bad');assert.match(c.INSIGHTS_NOTE.text,/No active connection/);
 c.INSIGHTS_ME={connected:[{platform:'tiktok',status:'active'}]};await c.takeInsightsReturn();assert.equal(c.INSIGHTS_NOTE.tone,'good');assert.match(c.INSIGHTS_NOTE.text,/active saved connection/);
});
