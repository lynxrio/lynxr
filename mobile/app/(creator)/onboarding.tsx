import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,Image,Switch,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {niches,readProfile,steps,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import type {CreatorRow} from '../../src/contracts';
import {useLibrary} from '../../src/library';
import {client} from '../../src/native-client';
import {productApi,ProductConflict} from '../../src/product-api';
import {studioService} from '../../src/studio/service';
import {calibrationHooks,summarizeVoice,type VoiceSnapshot} from '../../src/voice-calibration';
import {Choice,FlowButton,FlowError,FlowField,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
const expansionSetup=process.env.EXPO_PUBLIC_APP_STORE_RELEASE!=='1';
export default function Onboarding(){
 const owner=useSession()!.user.id,router=useRouter(),{refresh}=useLibrary();
 const api=useMemo(()=>productApi(client!,owner),[owner]),alive=useRef(true),lock=useRef(false);
 const [row,setRow]=useState<CreatorRow|null>(null),[profile,setProfile]=useState<CreatorProfile|null>(null),[name,setName]=useState(''),[username,setUsername]=useState(''),[adult,setAdult]=useState(false),[analysis,setAnalysis]=useState(false);
 const [voiceSnap,setVoiceSnap]=useState<VoiceSnapshot|null>(null),[voiceConsent,setVoiceConsent]=useState(false),[analyzeConsent,setAnalyzeConsent]=useState(false),[syncVoice,setSyncVoice]=useState(false),[delivery,setDelivery]=useState(''),[pronunciation,setPronunciation]=useState(''),[activeSlot,setActiveSlot]=useState<number|null>(null),[voiceNote,setVoiceNote]=useState<string|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false),[latest,setLatest]=useState<string|null>(null);
 useEffect(()=>{alive.current=true;void load(true);return()=>{alive.current=false;};},[api,owner]);
 useFocusEffect(useCallback(()=>()=>{void studioService(owner).voiceCancel().catch(()=>{});},[owner]));
 async function loadVoice(restorePreferences=false){
  try{const s=await studioService(owner).voiceSnapshot();if(alive.current){setVoiceSnap(s);setActiveSlot(s.recording?activeSlot:null);if(restorePreferences&&s.summary){setDelivery(s.summary.deliveryPreference);setPronunciation(s.summary.pronunciationPreference);}}}
  catch(e){if(alive.current)setVoiceNote(e instanceof Error?e.message:'Voice calibration is unavailable on this device.');}
 }
 useEffect(()=>{if(expansionSetup&&profile?.step==='voice')void loadVoice(true);},[profile?.step]);
 useEffect(()=>{
  if(!expansionSetup||profile?.step!=='voice')return;
  const listener=AppState.addEventListener('change',state=>{if(state==='active')void loadVoice();});
  // Native capture stops at 45 seconds or interruption; refresh its actual state.
  const timer=voiceSnap?.recording?setInterval(()=>void loadVoice(),1000):undefined;
  return()=>{listener.remove();if(timer)clearInterval(timer);};
 },[profile?.step,voiceSnap?.recording,owner]);
 async function load(replace:boolean){
  if(lock.current)return;lock.current=true;setLoading(true);setError(null);
  try{const r=await api.read(),p=readProfile(r?.data??{});if(!alive.current)return;setRow(r);setConflict(false);
   if(replace){setProfile(p.step==='complete'?{...p,step:'profile'}:p);setName(r?.data.name??'');setUsername(p.username??'');setAdult(!!p.eligibilityConfirmedAt);setAnalysis(!!p.analysisConsent);setDelivery(p.voiceCalibration?.deliveryPreference??'');setPronunciation(p.voiceCalibration?.pronunciationPreference??'');}
   else setLatest(`Latest saved profile: ${r?.data.name||'No name'}, ${(p.niches||[]).join(', ')||'no niches'}, ${p.weeklyGoal} posts/week. Your draft is still shown. Review it before saving.`);
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Couldn’t load your setup. Try again.');}
  finally{lock.current=false;if(alive.current)setLoading(false);}
 }
 async function save(step:OnboardingStep){
  if(!profile||lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   let voicePatch:{voiceCalibration?:CreatorProfile['voiceCalibration']}={};
   if(profile.step==='voice'){
    if(syncVoice){
     if(!voiceSnap?.summary)throw Error('Save a timing estimate on this device before choosing profile sync.');
     voicePatch={voiceCalibration:voiceSnap.summary};
    }
   }
   const r=await api.profileSave({name,username,niches:profile.niches,weeklyGoal:profile.weeklyGoal,consistency:profile.consistency,...(adult?{adult:true as const}:{}),...(expansionSetup?{analysisConsent:analysis}:{}),...(expansionSetup&&profile.avatar!==undefined?{avatar:profile.avatar}:{}),...voicePatch,step},row?.updated_at??null);
   if(!alive.current)return;setRow(r);setProfile(readProfile(r.data));setLatest(null);await refresh();if(alive.current&&step==='complete')router.replace('/');
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'Couldn’t save your setup. Your draft is retained.');setConflict(e instanceof ProductConflict);}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function voiceAction(kind:'start'|'stop'|'analyze'|'save'|'delete'|'clearLocal'|'clearCloud',slot?:number){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);setVoiceNote(null);
  try{
   const svc=studioService(owner);
   if(kind==='start'){const s=await svc.voiceStart(slot!,voiceConsent);if(alive.current){setVoiceSnap(s);setActiveSlot(slot!);}}
   else if(kind==='stop'){const s=await svc.voiceStop();if(alive.current){setVoiceSnap(s);setActiveSlot(null);}}
   else if(kind==='analyze'){const s=await svc.voiceAnalyze(analyzeConsent);if(alive.current){setVoiceSnap(s);setVoiceNote('Review the timing estimate, then save it to use in Studio. Nothing has been uploaded.');}}
   else if(kind==='save'){
    if(!voiceSnap)throw Error('Record and analyze three hooks first.');
    const summary=summarizeVoice(voiceSnap,{delivery,pronunciation},new Date().toISOString());
    const s=await svc.voiceSaveSummary(summary,voiceSnap.recordings.map(r=>r.id));
    if(alive.current){setVoiceSnap(s);setVoiceNote('Timing estimate saved on this device. Studio can now use it.');}
   }
   else if(kind==='clearCloud'){
    const r=await api.profileSave({voiceCalibration:null},row?.updated_at??null);
    if(alive.current){setRow(r);setProfile(p=>p?{...p,voiceCalibration:null}:p);setSyncVoice(false);setVoiceNote('Synced timing summary removed from your profile. Local recordings and estimate are retained.');await refresh();}
   }
   else {const s=await (kind==='clearLocal'?svc.voiceDeleteAll():svc.voiceDeleteRecordings());if(alive.current){setVoiceSnap(s);setActiveSlot(null);if(kind==='clearLocal')setSyncVoice(false);setVoiceNote(kind==='clearLocal'?'Local recordings and timing estimate deleted. A synced profile summary must be removed separately below.':'Local recordings deleted. Your saved timing estimate is retained.');}}
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'Voice calibration action failed.');if(e instanceof ProductConflict)setConflict(true);}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function chooseAvatar(){
  if(lock.current||!profile)return;lock.current=true;setBusy(true);setError(null);
  try{const image=await studioService(owner).chooseAvatar();if(alive.current&&image)setProfile({...profile,avatar:image});}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Couldn’t choose a profile photo.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const step=profile?.step??'profile',index=steps.indexOf(step),voiceActive=!!voiceSnap?.recording||!!voiceSnap?.analyzing,blocked=loading||busy||!profile||conflict||voiceActive;
 const titles={profile:'Let’s meet you.',niches:'Your kind of content.',goals:'Find your rhythm.',connections:'Your accounts.',brand:'Make it your own.',voice:'Your voice.',complete:'You’re ready.'};
 return <FlowScreen title={titles[step]} detail={`Creator setup · ${Math.min(index+1,6)} of 6. Saved steps resume across devices.`} footer={<>
  <FlowError message={error}/>{conflict&&<FlowButton secondary label="Load latest revision; keep my draft" onPress={()=>void load(false)}/>}
  <FlowButton label={step==='voice'?'Finish setup':busy?'Saving…':'Save and continue'} busy={busy} disabled={blocked||step==='profile'&&(!name.trim()||!adult)} onPress={()=>void save(steps[Math.min(index+1,steps.length-1)])}/>
  <FlowButton secondary label="Back to home" disabled={busy||voiceActive} onPress={()=>router.replace('/')}/>
 </>}>
  {loading&&<FlowText>Loading your saved setup…</FlowText>}
  {!profile&&!loading&&<FlowButton label="Retry loading setup" onPress={()=>void load(true)}/>}
  {latest&&<FlowText quiet>{latest}</FlowText>}
  {profile&&step==='profile'&&<View style={flowStyles.card}>
   {expansionSetup&&profile.avatar&&<Image source={{uri:profile.avatar}} accessibilityLabel="Profile photo preview" style={{width:96,height:96,borderRadius:48}}/>}
   {expansionSetup&&<FlowButton secondary label="Choose a profile photo" disabled={busy} onPress={()=>void chooseAvatar()}/>}
   {expansionSetup&&profile.avatar&&<FlowButton secondary label="Remove photo from profile draft" disabled={busy} onPress={()=>setProfile({...profile,avatar:null})}/>}
   {expansionSetup&&<FlowText quiet>Only a small thumbnail is saved to your private Lynxr profile when you choose Save and continue. Original photo metadata is removed. Choosing a photo alone does not upload it.</FlowText>}
   <FlowField label="Your name" value={name} onChangeText={setName} maxLength={120} editable={!busy}/>
   <FlowField label="Creator username (optional)" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} maxLength={30} editable={!busy}/>
   <FlowText quiet>This is your display username; it does not reserve a social handle.</FlowText>
   <View style={flowStyles.row}><View style={{flex:1}}><FlowText>I am 18 or older.</FlowText><FlowText quiet>No birth date is collected.</FlowText></View><Switch accessibilityLabel="I am 18 or older" value={adult} onValueChange={setAdult} disabled={busy}/></View>
  </View>}
  {profile&&step==='niches'&&<><FlowText>Choose up to three. You can change them later.</FlowText><View style={flowStyles.row}>{niches.map(n=><Choice key={n} label={n} selected={profile.niches.includes(n)} disabled={busy||!profile.niches.includes(n)&&profile.niches.length>=3} onPress={()=>setProfile({...profile,niches:profile.niches.includes(n)?profile.niches.filter(x=>x!==n):[...profile.niches,n]})}/>)}</View></>}
  {profile&&step==='goals'&&<View style={flowStyles.card}><FlowText>Videos per week</FlowText><View style={flowStyles.row}>{[1,2,3,4,5,7,10,14,21].map(n=><Choice key={n} label={String(n)} selected={profile.weeklyGoal===n} disabled={busy} onPress={()=>setProfile({...profile,weeklyGoal:n})}/>)}</View><FlowText>Consistency</FlowText><View style={flowStyles.row}>{(['build','maintain'] as const).map(n=><Choice key={n} label={n==='build'?'Build a habit':'Maintain my rhythm'} selected={profile.consistency===n} disabled={busy} onPress={()=>setProfile({...profile,consistency:n})}/>)}</View></View>}
  {step==='connections'&&!expansionSetup&&<FlowText>Account connections are unavailable in this version. Continue to create without connecting an account.</FlowText>}
  {step==='connections'&&expansionSetup&&<View style={flowStyles.card}><FlowText>Connect your own creator accounts to see available performance evidence. This step is optional.</FlowText><FlowButton secondary label="Manage Instagram and TikTok" onPress={()=>router.push('/connections')}/><View style={flowStyles.row}><View style={{flex:1}}><FlowText>Authorize background account analysis</FlowText><FlowText quiet>Only content and metrics from your authorized accounts. No model training permission. Analysis remains unavailable until an approved connection and processing service are ready.</FlowText></View><Switch accessibilityLabel="Authorize background account analysis" value={analysis} onValueChange={setAnalysis} disabled={busy}/></View></View>}
  {step==='brand'&&<View style={flowStyles.card}><FlowText>Working with a brand? Add its context or review a campaign brief. Both are optional.</FlowText><FlowButton secondary label="Manage brands" onPress={()=>router.push('/brands')}/><FlowButton secondary label="Campaigns and briefs" onPress={()=>router.push('/discover')}/></View>}
  {step==='voice'&&!expansionSetup&&<FlowText>Optional pace calibration is unavailable in this version. Finish setup to open your library and native Studio.</FlowText>}
  {step==='voice'&&expansionSetup&&<View style={flowStyles.card}>
   <FlowText>Optional 3-hook pace calibration. Raw audio stays only on this device and is never uploaded.</FlowText>
   {voiceNote&&<FlowText quiet>{voiceNote}</FlowText>}
   <View style={flowStyles.row}><View style={{flex:1}}><FlowText>Allow local microphone recording</FlowText><FlowText quiet>Saves up to 45s per hook in a private per-owner folder.</FlowText></View><Switch accessibilityLabel="Allow local microphone recording" value={voiceConsent} onValueChange={setVoiceConsent} disabled={busy}/></View>
   {calibrationHooks.map((prompt,slot)=>{
    const rec=voiceSnap?.recordings.find(r=>r.slot===slot);
    const isRec=!!voiceSnap?.recording&&activeSlot===slot;
    return <View key={slot} style={flowStyles.card}>
     <FlowText>{`Hook ${slot+1}: “${prompt}”`}</FlowText>
     <FlowText quiet>{isRec?'Recording…':rec?`Recorded ${rec.duration.toFixed(1)}s${rec.speech?' · analyzed':' · not analyzed'}`:'Not recorded yet'}</FlowText>
     <FlowButton secondary label={isRec?'Stop recording':rec?'Retake hook':'Record hook'} disabled={busy||(!isRec&&(!voiceConsent||!!voiceSnap?.recording||!!voiceSnap?.analyzing))} onPress={()=>void voiceAction(isRec?'stop':'start',slot)}/>
    </View>;
   })}
   <View style={flowStyles.row}><View style={{flex:1}}><FlowText>Allow on-device speech timing analysis</FlowText><FlowText quiet>Uses Apple on-device Speech Recognition only; no cloud upload.</FlowText></View><Switch accessibilityLabel="Allow on-device speech timing analysis" value={analyzeConsent} onValueChange={setAnalyzeConsent} disabled={busy}/></View>
   <FlowButton secondary label={voiceSnap?.analyzing?'Analyzing…':'Analyze pace (3 hooks)'} disabled={busy||!analyzeConsent||!!voiceSnap?.recording||!!voiceSnap?.analyzing||(voiceSnap?.recordings.length??0)!==3} onPress={()=>void voiceAction('analyze')}/>
   <FlowField label="Delivery preference (optional)" value={delivery} onChangeText={setDelivery} maxLength={300} editable={!busy}/>
   <FlowField label="Pronunciation notes (optional)" value={pronunciation} onChangeText={setPronunciation} maxLength={300} editable={!busy}/>
   {voiceSnap&&voiceSnap.recordings.length===3&&voiceSnap.recordings.every(r=>r.speech?.engine==='apple_on_device')&&(()=>{
    try{const est=summarizeVoice(voiceSnap,{delivery,pronunciation},new Date().toISOString());return <View style={flowStyles.card}>
     <FlowText>{`Estimated pace: ${est.suggestedWpm} WPM`}</FlowText>
     <FlowText quiet>{`Speech ${est.speechSeconds}s · Pauses ${est.pauseSeconds}s across ${est.recognizedWords} recognized words. Editable suggestion only; manual controls remain in Studio.`}</FlowText>
     <FlowButton secondary label="Save timing estimate on this device" disabled={busy||voiceActive} onPress={()=>void voiceAction('save')}/>
    </View>;}catch(e){return <FlowText quiet>{e instanceof Error?e.message:'Re-record or analyze hooks to estimate pace.'}</FlowText>;}
   })()}
   {voiceSnap?.summary&&<View style={flowStyles.card}>
    <FlowText>{`Saved on this device: ${voiceSnap.summary.suggestedWpm} WPM`}</FlowText>
    <FlowText quiet>Estimated reading pace; manual speed controls and live voice following remain available in Studio.</FlowText>
    <View style={flowStyles.row}><View style={{flex:1}}><FlowText>Sync timing summary to profile</FlowText><FlowText quiet>Finish setup uploads this saved estimate and its manual notes only — never audio or transcripts.</FlowText></View><Switch accessibilityLabel="Sync timing summary to profile" value={syncVoice} onValueChange={setSyncVoice} disabled={busy||voiceActive}/></View>
   </View>}
   {profile?.voiceCalibration&&<><FlowText quiet>{`Synced profile summary: ${profile.voiceCalibration.suggestedWpm} WPM (on-device timing estimate).`}</FlowText><FlowButton secondary label="Remove synced timing summary now" disabled={busy||conflict||voiceActive} onPress={()=>void voiceAction('clearCloud')}/></>}
   {(voiceSnap?.recordings.length??0)>0&&<FlowButton secondary label="Delete local calibration recordings" disabled={busy} onPress={()=>void voiceAction('delete')}/>}
   <FlowButton secondary label="Delete all local calibration data" disabled={busy||voiceActive} onPress={()=>void voiceAction('clearLocal')}/>
  </View>}
  {index>0&&index<6&&<FlowButton secondary label="Previous step" disabled={blocked} onPress={()=>void save(steps[index-1])}/>}
 </FlowScreen>;
}
