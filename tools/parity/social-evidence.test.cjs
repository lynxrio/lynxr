const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../../shared/social-evidence');
function fixture(){return {version:1,accounts:[{platform:'tiktok',handle:'fixture.creator',snapshot:{version:1,provider:'tiktok_display_v2',observedAt:'2026-12-21T00:00:00Z',account:{followers:0,following:null,likes:12,publicVideos:1},coverage:{scope:'authorized_account_public_videos',limit:100,pages:1,hasMore:false,statisticsAuthorized:true,fields:['id','create_time','share_url','video_description','duration','title','view_count','like_count','comment_count','share_count']},videos:[{id:'7311000000000000001',url:'https://www.tiktok.com/@fixture.creator/video/7311000000000000001',caption:'SYNTHETIC SHAPE FIXTURE',publishedAt:null,durationSeconds:12,views:0,likes:null,comments:null,shares:2}]}}]};}
test('browser and native share an exact detached secret-free evidence projection',()=>{
 const raw=fixture(),result=E.parseEvidence(raw);assert.equal(result[0].snapshot.account.followers,0);assert.equal(result[0].snapshot.account.following,null);
 result[0].snapshot.videos[0].views=10;assert.equal(raw.accounts[0].snapshot.videos[0].views,0);
 const context={URL};vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/social-evidence'),'utf8'),context);
 assert.equal(JSON.stringify(context.LynxrSocialEvidence.parseEvidence(raw)),JSON.stringify(E.parseEvidence(raw)));
 assert.deepEqual(E.parseEvidence({version:1,accounts:[]}),[]);
});
test('extra grant fields, sensitive blobs and missing counts cannot enter client evidence',()=>{
 const changes=[v=>v.access_token='NO',v=>v.accounts[0].refreshToken='NO',v=>v.accounts[0].snapshot.account.followers={access_token:'NO'},v=>v.accounts[0].snapshot.rawProviderBody={token:'NO'},v=>delete v.accounts[0].snapshot.videos[0].likes,v=>v.accounts[0].snapshot.videos[0].url+='?access_token=NO'];
 for(const change of changes){const raw=fixture();change(raw);assert.throws(()=>E.parseEvidence(raw));}
});
test('pagination/metric/identity corruption stays unavailable rather than becoming a trend or zero',()=>{
 for(const change of [v=>v.accounts[0].snapshot.coverage.pages=1.5,v=>v.accounts[0].snapshot.coverage.statisticsAuthorized=false,v=>v.accounts[0].snapshot.provider='tiktok_business_legacy',v=>v.accounts.push(v.accounts[0]),v=>v.accounts[0].snapshot.videos.push(v.accounts[0].snapshot.videos[0]),v=>v.accounts[0].snapshot.videos[0].shares=-1,v=>v.accounts[0].snapshot.videos[0].url='https://www.tiktok.com/@creator/video/999']){
  const raw=fixture();change(raw);assert.throws(()=>E.parseEvidence(raw));
 }
});
