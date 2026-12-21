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
test('avatar only accepts a bounded inline JPEG thumbnail and can be removed without touching profile fields',()=>{
 const avatar='data:image/jpeg;base64,/9j/AAAA';
 const d=P.saveProfile({name:'Sam',custom:'keep'},{avatar},now);assert.equal(d.creatorProfile.avatar,avatar);assert.equal(d.name,'Sam');
 assert.equal(P.saveProfile(d,{avatar:null},now).creatorProfile.avatar,null);
 for(const invalid of ['https://tracker.invalid/avatar.jpg','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,/9j/a','data:image/jpeg;base64,/9j/'+ 'A'.repeat(65536)])assert.throws(()=>P.saveProfile(d,{avatar:invalid},now));
 assert.throws(()=>P.readProfile({...d,creatorProfile:{...d.creatorProfile,avatar:'https://foreign.invalid/'}}));
});
test('voiceCalibration validates bounded on-device timing summaries and supports null removal',()=>{
 const voice={version:1,kind:'on_device_timing_estimate',measuredAt:now,hooks:3,recognizedWords:24,durationSeconds:12,speechSeconds:10,pauseSeconds:2,suggestedWpm:120,deliveryPreference:'Warm',pronunciationPreference:'Lynxr'};
 const d=P.saveProfile({name:'Sam'},{voiceCalibration:voice},now);
 assert.deepEqual(d.creatorProfile.voiceCalibration,voice);
 assert.equal(P.saveProfile(d,{voiceCalibration:null},now).creatorProfile.voiceCalibration,null);
 for(const bad of [
  {...voice,hooks:2},
  {...voice,kind:'cloud_biometric'},
  {...voice,suggestedWpm:300},
  {...voice,pauseSeconds:9},
  {...voice,audioUrl:'https://example.com/a.m4a'},
 ])assert.throws(()=>P.saveProfile(d,{voiceCalibration:bad},now));
});
