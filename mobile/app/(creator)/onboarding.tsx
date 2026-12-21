import {useEffect,useMemo,useRef,useState} from 'react';
import {Switch,View} from 'react-native';
import {useRouter} from 'expo-router';
import {niches,readProfile,steps,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import type {CreatorRow} from '../../src/contracts';
import {useLibrary} from '../../src/library';
import {client} from '../../src/native-client';
import {productApi,ProductConflict} from '../../src/product-api';
import {Choice,FlowButton,FlowError,FlowField,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
export default function Onboarding(){
 const owner=useSession()!.user.id,router=useRouter(),{refresh}=useLibrary();
 const api=useMemo(()=>productApi(client!,owner),[owner]),alive=useRef(true),lock=useRef(false);
 const [row,setRow]=useState<CreatorRow|null>(null),[profile,setProfile]=useState<CreatorProfile|null>(null),[name,setName]=useState(''),[username,setUsername]=useState(''),[adult,setAdult]=useState(false),[analysis,setAnalysis]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false),[latest,setLatest]=useState<string|null>(null);
 useEffect(()=>{alive.current=true;void load(true);return()=>{alive.current=false;};},[api]);
 async function load(replace:boolean){
  if(lock.current)return;lock.current=true;setLoading(true);setError(null);
  try{const r=await api.read(),p=readProfile(r?.data??{});if(!alive.current)return;setRow(r);setConflict(false);
   if(replace){setProfile(p.step==='complete'?{...p,step:'profile'}:p);setName(r?.data.name??'');setUsername(p.username??'');setAdult(!!p.eligibilityConfirmedAt);setAnalysis(!!p.analysisConsent);}
   else setLatest(`Latest saved profile: ${r?.data.name||'No name'}, ${(p.niches||[]).join(', ')||'no niches'}, ${p.weeklyGoal} posts/week. Your draft is still shown. Review it before saving.`);
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Couldn’t load your setup. Try again.');}
  finally{lock.current=false;if(alive.current)setLoading(false);}
 }
 async function save(step:OnboardingStep){
  if(!profile||lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const r=await api.profileSave({name,username,niches:profile.niches,weeklyGoal:profile.weeklyGoal,consistency:profile.consistency,...(adult?{adult:true as const}:{}),analysisConsent:analysis,step},row?.updated_at??null);
   if(!alive.current)return;setRow(r);setProfile(readProfile(r.data));setLatest(null);await refresh();if(alive.current&&step==='complete')router.replace('/');
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'Couldn’t save your setup. Your draft is retained.');setConflict(e instanceof ProductConflict);}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const step=profile?.step??'profile',index=steps.indexOf(step),blocked=loading||busy||!profile||conflict;
 const titles={profile:'Let’s meet you.',niches:'Your kind of content.',goals:'Find your rhythm.',connections:'Your accounts.',brand:'Make it your own.',voice:'Your voice.',complete:'You’re ready.'};
 return <FlowScreen title={titles[step]} detail={`Creator setup · ${Math.min(index+1,6)} of 6. Saved steps resume across devices.`} footer={<>
  <FlowError message={error}/>{conflict&&<FlowButton secondary label="Load latest revision; keep my draft" onPress={()=>void load(false)}/>}
  <FlowButton label={step==='voice'?'Finish setup':busy?'Saving…':'Save and continue'} busy={busy} disabled={blocked||step==='profile'&&(!name.trim()||!adult)} onPress={()=>void save(steps[Math.min(index+1,steps.length-1)])}/>
  <FlowButton secondary label="Back to home" disabled={busy} onPress={()=>router.replace('/')}/>
 </>}>
  {loading&&<FlowText>Loading your saved setup…</FlowText>}
  {!profile&&!loading&&<FlowButton label="Retry loading setup" onPress={()=>void load(true)}/>}
  {latest&&<FlowText quiet>{latest}</FlowText>}
  {profile&&step==='profile'&&<View style={flowStyles.card}>
   <FlowField label="Your name" value={name} onChangeText={setName} maxLength={120} editable={!busy}/>
   <FlowField label="Creator username (optional)" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} maxLength={30} editable={!busy}/>
   <FlowText quiet>This is your display username; it does not reserve a social handle.</FlowText>
   <View style={flowStyles.row}><View style={{flex:1}}><FlowText>I am 18 or older.</FlowText><FlowText quiet>No birth date is collected.</FlowText></View><Switch accessibilityLabel="I am 18 or older" value={adult} onValueChange={setAdult} disabled={busy}/></View>
  </View>}
  {profile&&step==='niches'&&<><FlowText>Choose up to three. You can change them later.</FlowText><View style={flowStyles.row}>{niches.map(n=><Choice key={n} label={n} selected={profile.niches.includes(n)} disabled={busy||!profile.niches.includes(n)&&profile.niches.length>=3} onPress={()=>setProfile({...profile,niches:profile.niches.includes(n)?profile.niches.filter(x=>x!==n):[...profile.niches,n]})}/>)}</View></>}
  {profile&&step==='goals'&&<View style={flowStyles.card}><FlowText>Videos per week</FlowText><View style={flowStyles.row}>{[1,2,3,4,5,7,10,14,21].map(n=><Choice key={n} label={String(n)} selected={profile.weeklyGoal===n} disabled={busy} onPress={()=>setProfile({...profile,weeklyGoal:n})}/>)}</View><FlowText>Consistency</FlowText><View style={flowStyles.row}>{(['build','maintain'] as const).map(n=><Choice key={n} label={n==='build'?'Build a habit':'Maintain my rhythm'} selected={profile.consistency===n} disabled={busy} onPress={()=>setProfile({...profile,consistency:n})}/>)}</View></View>}
  {step==='connections'&&<View style={flowStyles.card}><FlowText>Connect your own creator accounts to see available performance evidence. This step is optional.</FlowText><FlowButton secondary label="Manage Instagram and TikTok" onPress={()=>router.push('/connections')}/><View style={flowStyles.row}><View style={{flex:1}}><FlowText>Authorize background account analysis</FlowText><FlowText quiet>Only content and metrics from your authorized accounts. No model training permission. Analysis remains unavailable until an approved connection and processing service are ready.</FlowText></View><Switch accessibilityLabel="Authorize background account analysis" value={analysis} onValueChange={setAnalysis} disabled={busy}/></View></View>}
  {step==='brand'&&<View style={flowStyles.card}><FlowText>Working with a brand? Add its context or review a campaign brief. Both are optional.</FlowText><FlowButton secondary label="Manage brands" onPress={()=>router.push('/brands')}/><FlowButton secondary label="Campaigns and briefs" onPress={()=>router.push('/discover')}/></View>}
  {step==='voice'&&<View style={flowStyles.card}><FlowText>Voice calibration is optional. Camera, recording and manual teleprompter controls are available in Studio.</FlowText><FlowText quiet>Voice calibration is not available in this build. You can adjust teleprompter speed manually in Studio. Finishing setup opens your homepage.</FlowText></View>}
  {index>0&&index<6&&<FlowButton secondary label="Previous step" disabled={blocked} onPress={()=>void save(steps[index-1])}/>}
 </FlowScreen>;
}
