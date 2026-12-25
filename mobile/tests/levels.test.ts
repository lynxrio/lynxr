import assert from 'node:assert/strict';
import test from 'node:test';
import {bestOf,creatorPath,levelFor,levels} from '../src/levels';
import type {HomeVideo} from '../src/home-model';
const video=(views:number|null)=>({key:String(views),platform:'tiktok',views,posted_at:'2026-12-01T00:00:00Z'}) as HomeVideo,none={views:0,weeks:0};
const path=(views:number,weeks=0,linked:boolean|null=true)=>creatorPath({videos:views?[video(views)]:[],projects:[],best:{views,weeks},linked});
test('the level comes from the best video, right at its number',()=>{
 assert.equal(levelFor(0).id,'normie');assert.equal(levelFor(9_999).id,'normie');
 for(const l of levels)assert.equal(levelFor(l.views).id,l.id);
});
test('what was reached is never taken back',()=>{
 assert.deepEqual(bestOf([],null,{views:12_000,weeks:5}),{views:12_000,weeks:5});
 assert.deepEqual(bestOf([video(40),video(null),video(900)],2,none),{views:900,weeks:2});
 assert.deepEqual(bestOf(null,null,none),none);
});
test('a new person has an account and one thing to do',()=>{
 const p=path(0);assert.equal(p.level,'mid-tier normie');assert.deepEqual(p.steps.filter(s=>s.done).map(s=>s.id),['account']);
 assert.deepEqual(p.steps.filter(s=>s.now).map(s=>[s.id,s.todo]),[['filmed','make']]);
});
test('past videos check themselves off, and later wins do not wait for earlier steps',()=>{
 const p=path(120_000,1);assert.equal(p.level,'micro influencer');assert.equal(p.next?.name,'influencer');
 assert.deepEqual(p.steps.filter(s=>!s.done).map(s=>s.id),['weeks','influencer','mega','streamer','boss']);
 assert.equal(p.steps.find(s=>s.now)?.detail,'you’re on 1');
});
test('without a linked account the next number asks for one, and never while it is still loading',()=>{
 const filmed={script:{id:'x'},takes:[{state:'ready',kind:'camera'}]} as never,at=(linked:boolean|null)=>creatorPath({videos:null,projects:[filmed],best:none,linked}).steps.find(s=>s.now)!;
 assert.deepEqual([at(false).id,at(false).todo],['posted','link']);assert.equal(at(null).todo,'make');
});
test('the top has nowhere further to go',()=>{const p=path(200_000_000,9);assert.equal(p.next,null);assert.ok(p.steps.every(s=>s.done));});
