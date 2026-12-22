import {test} from 'node:test';import assert from 'node:assert/strict';
import {newUnscriptedProject} from '../src/studio/model';import {creatorContext,reportPublication,evidenceSummary} from '../src/studio/intelligence';
test('reported publication retains lineage without fabricating ownership, performance or causal learning',()=>{
 let i=0;let p=newUnscriptedProject('owner',()=>String(++i),'2026-12-22');p.exports=[{id:'e',file:'exports/a.mp4',status:'done',recipeRevision:2}];
 p=reportPublication(p,'e','https://instagram.com/reel/abc/?igsh=tracking','r','2026-12-22');assert.equal(p.publications![0]!.url,'https://instagram.com/reel/abc/');assert.equal(p.publications![0]!.verification,'creator_reported');
 assert.equal(reportPublication(p,'e','https://instagram.com/p/abc/','duplicate','2026-12-22'),p);assert.equal(evidenceSummary(p).verifiedPerformanceSamples,0);assert.throws(()=>reportPublication(p,'missing','https://instagram.com/p/abc/','r','2026-12-22'));
 assert.throws(()=>reportPublication(p,'e','https://evil.example/a','r','2026-12-22'));
});
test('creator context includes bounded relevant context and excludes private profile material',()=>{
 const c=creatorContext({name:'Private name',creatorProfile:{version:1,step:'complete',niches:['tech'],weeklyGoal:3,consistency:'build',avatar:null},brands:[{id:'b',name:'Brand',niche:'tech',objective:'Teach',private:'excluded'}]},'b','2026-12-22');
 assert.deepEqual(c.niches,['tech']);assert.equal(c.brand?.objective,'Teach');assert.equal(JSON.stringify(c).includes('private'),false);
});
