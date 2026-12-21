import test from 'node:test';
import assert from 'node:assert/strict';
import {homeModel} from '../src/home-model';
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
