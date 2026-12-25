import test from 'node:test';
import assert from 'node:assert/strict';
import {bigWins,filmedVideos,homeModel,nextUp,momentLine,moments,postedVideos,postingWeek} from '../src/home-model';
import type {ObservedPost} from '../src/social-api';
import {saveProfile} from '../../shared/creator-profile';
const now=new Date('2026-12-23T12:00:00Z');
const post=(id:number,at:string|null):ObservedPost=>({id,platform:'instagram',handle:'creator',url:'https://www.instagram.com/reel/Example/',caption:null,posted_at:at,views:null,likes:null,comments:null,metrics_at:null,origin:'tracked',adaptation_id:null});
test('home never invents metrics, user targets, publication dates or global trends',()=>{
 const unavailable=homeModel({},null,now);assert.equal(unavailable.target,null);assert.equal(unavailable.observedThisWeek,null);assert.equal(unavailable.streakWeeks,null);assert.deepEqual(unavailable.sources,[]);
 const empty=homeModel({},[],now);assert.equal(empty.observedThisWeek,0);assert.equal(empty.streakWeeks,null);
});
test('weekly goals use UTC, exclude future dates and preserve unavailable metric values',()=>{
 const data=saveProfile({name:'Sam'},{weeklyGoal:1,adult:true,step:'complete'},now.toISOString());
 const rows=[post(1,'2026-12-21T00:00:00Z'),post(2,'2026-12-20T23:59:59Z'),post(3,'2026-12-25T00:00:00Z'),post(4,null)];
 const m=homeModel(data,rows,now);assert.equal(m.weekStart,'2026-12-21T00:00:00.000Z');assert.equal(m.observedThisWeek,1);assert.equal(m.streakWeeks,2);assert.equal(m.recent![0].views,null);
 const capped=homeModel(data,Array.from({length:200},(_,i)=>post(i,'2026-12-21T00:00:00Z')),now);assert.equal(capped.capped,true);assert.equal(capped.streakWeeks,null);
});
test('reference hooks retain speech/OCR distinctions and saved/dismiss actions',()=>{
 const data={library:[{id:'speech',url:'https://www.instagram.com/reel/FixtureABC1/',canon:'',platform:'instagram'},{id:'text',url:'https://www.instagram.com/reel/FixtureABC2/',canon:'',platform:'instagram'},{id:'dismissed',url:'https://www.instagram.com/reel/FixtureABC3/',canon:'',platform:'instagram'}],adaptations:[{id:'s',libraryId:'speech',status:'done',source:{script:{segments:[[0,1,'Actual speech']] as [number,number,string][]}}},{id:'t',libraryId:'text',status:'done',source:{shots:[{onscreen_text:'Actual OCR',visual:'Model description'}]}}],sourceStates:{version:1,items:{dismissed:{state:'dismissed',updatedAt:now.toISOString()},text:{state:'saved',updatedAt:now.toISOString()}}}};
 const m=homeModel(data,[],now);assert.equal(m.sources.length,2);assert.equal(m.sources[0].hookKind,'On-screen text');assert.equal(m.sources[0].hook,'Actual OCR');assert.equal(m.sources[1].hookKind,'Spoken reference');
 assert.throws(()=>homeModel({...data,sourceStates:{version:2}},[],now),/newer/);
});
test('the posting week marks local days once, monday first, and never the future',()=>{
 const w=postingWeek(['2026-12-21T09:00:00Z','2026-12-21T20:00:00Z','2026-12-23T01:00:00Z','2026-12-24T01:00:00Z','2026-12-20T23:00:00Z',null,'nonsense'],now);
 assert.deepEqual(w,{days:[true,false,true,false,false,false,false],today:2});
 // 01:00 UTC on wednesday is still tuesday evening in New York.
 assert.deepEqual(postingWeek(['2026-12-23T01:00:00Z'],now,300).days,[false,true,false,false,false,false,false]);
 const data=saveProfile({name:'Sam'},{weeklyGoal:1,adult:true,step:'complete'},now.toISOString());
 assert.equal(homeModel(data,[post(1,'2026-12-21T03:00:00Z')],now,300).observedThisWeek,0);
});
test('posts merge across sources once, newest first, and take a cover only from a finished local video',()=>{
 const url='https://www.tiktok.com/@creator/video/7000000000000000001';
 const records=[{platform:'tiktok' as const,handle:'creator',snapshot:{observedAt:now.toISOString(),videos:[{id:'7000000000000000001',url,caption:'Mine',publishedAt:'2026-12-20T00:00:00Z',durationSeconds:null,views:5,likes:null,comments:null,shares:null}]}}] as never;
 const project={id:'p1',exports:[{id:'e1',file:'done.mp4',status:'done'},{id:'e2',file:'half.mp4',status:'failed'}],publications:[{url:url+'?x=1',exportId:'e1'}],takes:[],script:{title:'Mine'}} as never;
 const v=postedVideos(records,[{...post(1,'2026-12-22T00:00:00Z')},{...post(2,'2026-12-20T00:00:00Z'),platform:'tiktok',url}],[project]);
 assert.equal(v.length,2);assert.equal(v[0].posted_at,'2026-12-22T00:00:00Z');assert.equal(v[0].film,undefined);assert.equal(v[1].views,5);assert.deepEqual(v[1].film,{project:'p1',file:'done.mp4',start:0.4});
 const filmed=filmedVideos([{id:'p2',script:{title:'T'},takes:[{state:'ready',createdAt:'2026-12-21T15:00:00Z',file:'a'},{state:'ready',createdAt:'2026-12-21T16:00:00Z',file:'b'},{state:'damaged',createdAt:'2026-12-22T16:00:00Z',file:'c'}]} as never]);
 assert.equal(filmed.length,1);assert.equal(filmed[0].film!.file,'b');assert.equal(filmed[0].views,null);
});

test('a big win is measured against this person\'s own middle video on the same platform, and never guessed',()=>{
 const video=(id:number,views:number|null,days:number,platform:'tiktok'|'instagram'='tiktok')=>({key:'v'+id,url:null,title:null,platform,posted_at:new Date(now.getTime()-days*86400000).toISOString(),views,likes:null,comments:null,asOf:null});
 const usual=[90,100,100,110,5000].map((v,i)=>video(i+1,v,i+5));
 const wins=bigWins([video(9,100000,1),...usual],now);
 assert.equal(wins[0].video.key,'v9');assert.equal(wins[0].usual,100);assert.equal(wins[0].times,1000);
 assert.deepEqual(bigWins([video(9,100000,1),...usual.slice(0,4)],now),[],'too few videos to know what is usual');
 assert.deepEqual(bigWins([video(9,100000,1,'instagram'),...usual.slice(0,4)],now),[],'another platform is not their usual');
 assert.ok(!bigWins([video(9,900,1),...usual],now).some(w=>w.video.key==='v9'),'too few views to celebrate');
 assert.ok(!bigWins([video(9,100000,45),...usual],now).some(w=>w.video.key==='v9'),'old news');
 assert.deepEqual(bigWins([video(9,null,1),...usual.slice(0,4)],now),[]);assert.deepEqual(bigWins(null,now),[]);
 assert.deepEqual(bigWins([video(9,100000,1),...[1,2,3,4,5].map(i=>video(i,0,i+3))],now),[],'nothing to compare with');
});

test('moments: a first video only while it is the only one, and goal and streak are never both',()=>{
 const base={videos:null,projects:[],count:null,target:null,weeks:null,weekStart:'2026-12-21T00:00:00.000Z',now};
 const film=(id:string,kind='camera',at='2026-12-23T09:00:00Z')=>({id,script:{title:'T'},takes:[{state:'ready',kind,createdAt:at,file:'a'}]}) as never;
 const kinds=(over:object)=>moments({...base,...over}).map(m=>m.kind);
 assert.deepEqual(kinds({}),[]);
 assert.deepEqual(kinds({projects:[film('a')]}),['first']);assert.deepEqual(kinds({projects:[film('a'),film('b')]}),[]);
 const practice={...(film('p') as object),script:{id:'onboarding-practice-v1',title:'P'}} as never;assert.deepEqual(kinds({projects:[practice]}),[],'practice is not the first');assert.deepEqual(kinds({projects:[practice,film('a')]}),['first']);
 assert.deepEqual(kinds({projects:[film('a','imported')]}),[],'bringing one in is not filming one');assert.deepEqual(kinds({projects:[film('a','camera','2026-11-01T09:00:00Z')]}),[],'too long ago');
 assert.deepEqual(kinds({count:2,target:3,weeks:4}),[]);assert.deepEqual(kinds({count:3,target:3,weeks:1}),['goal']);assert.deepEqual(kinds({count:3,target:3,weeks:null}),['goal']);assert.deepEqual(kinds({count:3,target:3,weeks:4}),['streak']);
 const say=(over:object)=>momentLine(moments({...base,...over})[0]!);
 assert.equal(say({count:3,target:3,weeks:1}),'3 for 3. you actually did it');assert.equal(say({count:5,target:3,weeks:1}),'5 this week. you actually did it');assert.equal(say({count:3,target:3,weeks:4}),'4 weeks straight. who’s stopping you');
 assert.equal(moments({...base,count:3,target:3})[0]!.key,'goal:2026-12-21');
});

test('the card on home names one real thing to do next',()=>{
 const video=(id:string,part:object={})=>({id,script:{id:'s-'+id},takes:[],exports:[],publications:[],...part}) as never;
 const script=(id:string,hook='Hi')=>({id,status:'done',brandId:'b',adaptation:{hook,beats:[]}}) as never;
 const take=[{state:'ready'}],done=[{id:'e',status:'done'}];
 assert.deepEqual(nextUp([],[]),{kind:'new'});
 // The last one touched wins, whatever is left to do on it.
 assert.equal(nextUp([video('a',{takes:take}),video('b',{takes:take,exports:done})],[script('x')]).kind,'edit');
 assert.equal(nextUp([video('a',{takes:take,exports:done})],[script('x')]).kind,'post');
 assert.equal(nextUp([video('a',{takes:[{state:'interrupted'}]})],[script('x')]).kind,'film');
 // Posted is finished with, and the practice clip is never something to go back to.
 const posted=video('a',{takes:take,exports:done,publications:[{exportId:'e'}]}),practice=video('p',{script:{id:'onboarding-practice-v1'},takes:take});
 const next=nextUp([posted,practice],[script('a-empty',''),script('x')]);
 assert.ok(next.kind==='script'&&next.job.id==='x');
 // A script that has been opened to film, as itself or as the original, is not new.
 assert.deepEqual(nextUp([video('q',{script:{id:'original:x'},takes:take,exports:done,publications:[{exportId:'e'}]})],[script('x')]),{kind:'new'});
});
