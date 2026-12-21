const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../../shared/creator-profile');
const now='2026-12-21T01:00:00Z';
test('profile contract executes identically on web and native; source document remains immutable',()=>{
 const browser={};vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/creator-profile'),'utf8'),browser);
 const original={brands:[{id:'b'}],adaptations:[{id:'script'}],custom:{keep:true}};
 const patch={name:' Sam ',username:'sam_creator',niches:['tech','pets'],adult:true,weeklyGoal:5,consistency:'maintain',step:'niches'};
 const result=P.saveProfile(original,patch,now);
 assert.deepEqual(JSON.parse(JSON.stringify(browser.LynxrCreatorProfile.saveProfile(original,patch,now))),result);
 assert.equal(result.name,'Sam');assert.equal(original.creatorProfile,undefined);assert.deepEqual(result.custom,original.custom);
});
test('resume, optional selections, completion and consent revocation persist without granting analysis',()=>{
 let d=P.saveProfile({name:'Sam'},{adult:true,step:'connections'},now);
 assert.equal(P.readProfile(d).step,'connections');assert.equal(d.creatorProfile.completedAt,undefined);
 d=P.saveProfile(d,{analysisConsent:true,step:'complete'},now);
 assert.equal(d.creatorProfile.completedAt,now);assert.deepEqual(d.creatorProfile.analysisConsent,{policy:'creator-analysis-v1',at:now});
 d=P.saveProfile(d,{analysisConsent:false},now);assert.equal(d.creatorProfile.analysisConsent,null);assert.equal(d.analysis,undefined);
});
test('invalid fields and future profile versions cannot overwrite account data',()=>{
 for(const patch of [{niches:['tech','tech']},{niches:['tech','food','pets','travel']},{niches:['invented']},{weeklyGoal:0},{weeklyGoal:22},{weeklyGoal:1.2},{adult:false},{username:'<script>'},{analysisConsent:'yes'},{step:'fake'},{tokens:'secret'},{step:'complete'}])assert.throws(()=>P.saveProfile({},patch,now));
 assert.throws(()=>P.saveProfile({creatorProfile:{version:2}},{name:'New'},now),/newer/);
 assert.throws(()=>P.saveProfile({}, {},'invalid'));
});
