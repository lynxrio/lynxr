/* Owner workspace profile contract. No network, storage or authorization grants. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.LynxrCreatorProfile=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const niches=Object.freeze(['skincare','fitness','food','tech','fashion','home','pets','finance','gaming','travel']);
  const steps=Object.freeze(['profile','niches','goals','connections','brand','voice','complete']);
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const clone=v=>JSON.parse(JSON.stringify(v));
  const avatar=v=>v===null||typeof v==='string'&&v.length<=65559&&(v.length-23)%4===0&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(v);
  const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
  function validVoice(v){
    const keys=['version','kind','measuredAt','hooks','recognizedWords','durationSeconds','speechSeconds','pauseSeconds','suggestedWpm','deliveryPreference','pronunciationPreference'];
    return v===null||object(v)&&Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k))&&v.version===1&&v.kind==='on_device_timing_estimate'&&date(v.measuredAt)&&v.hooks===3&&Number.isSafeInteger(v.recognizedWords)&&v.recognizedWords>=9&&v.recognizedWords<=2000&&Number.isFinite(v.durationSeconds)&&v.durationSeconds>=3&&v.durationSeconds<=138&&Number.isFinite(v.speechSeconds)&&v.speechSeconds>0&&v.speechSeconds<=v.durationSeconds&&Number.isFinite(v.pauseSeconds)&&v.pauseSeconds>=0&&v.pauseSeconds<=v.durationSeconds&&Math.abs(v.durationSeconds-v.speechSeconds-v.pauseSeconds)<0.03&&Number.isSafeInteger(v.suggestedWpm)&&v.suggestedWpm>=60&&v.suggestedWpm<=240&&['deliveryPreference','pronunciationPreference'].every(k=>typeof v[k]==='string'&&v[k].length<=300);
  }
  function readProfile(data){
    if(!object(data))throw Error('Your creator workspace is unavailable.');
    if(data.creatorProfile==null)return {version:1,step:'profile',niches:[],weeklyGoal:3,consistency:'build'};
    const p=data.creatorProfile;
    if(!object(p)||p.version!==1||!steps.includes(p.step)||!Array.isArray(p.niches)||p.niches.length>3||new Set(p.niches).size!==p.niches.length||p.niches.some(n=>!niches.includes(n))||!Number.isSafeInteger(p.weeklyGoal)||p.weeklyGoal<1||p.weeklyGoal>21||!['build','maintain'].includes(p.consistency))throw Error('This profile needs a newer version of Lynxr. Your saved work is retained.');
    if(p.voiceCalibration!==undefined&&!validVoice(p.voiceCalibration)||p.avatar!==undefined&&!avatar(p.avatar)||p.username!==undefined&&(typeof p.username!=='string'||p.username&&!/^[a-z0-9_]{3,30}$/.test(p.username))||['eligibilityConfirmedAt','completedAt','updatedAt'].some(k=>p[k]!==undefined&&!date(p[k]))||p.analysisConsent!=null&&(!object(p.analysisConsent)||p.analysisConsent.policy!=='creator-analysis-v1'||!date(p.analysisConsent.at)))throw Error('Your saved profile is incompatible. Update Lynxr before editing it.');
    return clone(p);
  }
  function saveProfile(data,patch,now){
    if(!object(patch)||!date(now))throw Error('Invalid profile update.');
    const allowed=['name','username','niches','weeklyGoal','consistency','adult','step','analysisConsent','avatar','voiceCalibration'];
    if(Object.keys(patch).some(k=>!allowed.includes(k)))throw Error('Unsupported profile field.');
    const next=clone(data),p=readProfile(data);
    if('voiceCalibration'in patch){if(!validVoice(patch.voiceCalibration))throw Error('Voice calibration summary is incompatible. Re-analyze your recordings.');p.voiceCalibration=clone(patch.voiceCalibration);}
    if('avatar'in patch){if(!avatar(patch.avatar))throw Error('Choose a supported profile thumbnail.');p.avatar=patch.avatar;}
    if('name'in patch){if(typeof patch.name!=='string'||patch.name.trim().length>120)throw Error('Use a name of at most 120 characters.');next.name=patch.name.trim();}
    if('username'in patch){if(typeof patch.username!=='string'||patch.username&&!/^[a-z0-9_]{3,30}$/.test(patch.username))throw Error('Use 3–30 lowercase letters, numbers or underscores for your username.');p.username=patch.username;}
    if('niches'in patch){if(!Array.isArray(patch.niches)||patch.niches.length>3||new Set(patch.niches).size!==patch.niches.length||patch.niches.some(n=>!niches.includes(n)))throw Error('Choose up to three creator niches.');p.niches=clone(patch.niches);}
    if('weeklyGoal'in patch){if(!Number.isSafeInteger(patch.weeklyGoal)||patch.weeklyGoal<1||patch.weeklyGoal>21)throw Error('Choose a weekly posting goal between 1 and 21.');p.weeklyGoal=patch.weeklyGoal;}
    if('consistency'in patch){if(!['build','maintain'].includes(patch.consistency))throw Error('Choose a consistency goal.');p.consistency=patch.consistency;}
    if('adult'in patch){if(patch.adult!==true)throw Error('Lynxr is for creators aged 18 or older.');p.eligibilityConfirmedAt=now;}
    if('analysisConsent'in patch){if(typeof patch.analysisConsent!=='boolean')throw Error('Choose whether to authorize account analysis.');p.analysisConsent=patch.analysisConsent?{policy:'creator-analysis-v1',at:now}:null;}
    if('step'in patch){if(!steps.includes(patch.step))throw Error('Invalid onboarding step.');p.step=patch.step;}
    if(p.step==='complete'){
      if(typeof next.name!=='string'||!next.name.trim()||!date(p.eligibilityConfirmedAt))throw Error('Add your name and confirm you are 18 or older before completing setup.');
      p.completedAt=p.completedAt||now;
    }
    p.updatedAt=now;next.creatorProfile=p;return next;
  }
  return Object.freeze({niches,steps,readProfile,saveProfile});
});
