import {test} from 'node:test';import assert from 'node:assert/strict';
import {showcase,videoIdentity,type ShowcaseObservation} from '../../shared/creator-showcase';
const observation=(id:string,views:number|null=10):ShowcaseObservation=>({ownerId:'a',ownership:'authorized_provider',provider:'tiktok_display_v2',platform:'tiktok',url:`https://www.tiktok.com/@creator/video/${id}`,title:id,observedAt:'2026-01-02',publishedAt:'2026-01-01',views,likes:null,comments:null,shares:null});
test('verified Lynxr lineage outranks other personal metrics; references never become personal',()=>{
 const a=observation('1',1),b=observation('2',999),ref={ownerId:'a',url:'https://instagram.com/reel/abc/',title:'Reference',niches:['tech']};
 const result=showcase({ownerId:'a',observations:[b,a],publications:[{ownerId:'a',verification:'provider_confirmed',url:a.url,scriptId:'s',projectId:'p',exportId:'e'}],references:[ref],niches:['tech']});
 assert.deepEqual(result.map(v=>v.kind),['lynxr','personal','niche_reference']);assert.equal(result[2]!.views,null);
});
test('canonical deduplication, measured zero, ownership, timestamps and capacity',()=>{
 const rows=[observation('1',null),observation('2',0),{...observation('3'),ownerId:'b'},{...observation('4'),publishedAt:'2099-01-01'}];
 const result=showcase({ownerId:'a',observations:rows,references:[{ownerId:'a',url:rows[1]!.url+'?tracking=1',title:'Duplicate',niches:[]}]});
 assert.deepEqual(result.map(v=>v.key),['tiktok:2','tiktok:1']);assert.equal(showcase({ownerId:'a',observations:Array.from({length:20},(_,i)=>observation(String(i+1)))}).length,8);
 assert.equal(videoIdentity('https://www.instagram.com/reel/abc/?x=1'),videoIdentity('https://instagram.com/p/abc/'));
 assert.equal(videoIdentity('https://evil.example/reel/abc'),null);
});
