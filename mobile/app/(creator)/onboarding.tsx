import {MorphGuy} from '../../src/onboarding/MorphGuy';
import {Avatar} from '../../src/redesign/Avatar';
import {haptic,thud} from '../../src/haptics';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {View} from 'react-native';
import {useRouter,useLocalSearchParams,useNavigation} from 'expo-router';
import {niches,readProfile,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import {client} from '../../src/native-client';
import {useLibrary} from '../../src/library';
import type {CreatorRow} from '../../src/contracts';
import {productApi,ProductConflict} from '../../src/product-api';
import {Agree,Choice,FlowError} from '../../src/redesign/ui';
import {Button,Press,Text} from '../../src/ui';
import {Gather} from '../../src/onboarding/Gather';
import {Goal} from '../../src/onboarding/Goal';
import {Scene,Heading,SceneField,Next,LynxrGuy,scene} from '../../src/onboarding/Scene';
import {studioService} from '../../src/studio/service';
import {canLink,useAccounts} from '../../src/redesign/Accounts';
// The count is fixed from the first screen; the greeting is not a step, so the bar waits where it was.
const order=[14,24,...(canLink?[25]:[]),16,17,19],steps:Record<number,number>=Object.fromEntries(order.map((p,i)=>[p,i+1]));
/** The same accounts page that lives in their profile, cut down to adding one. */
function LinkAccounts({onAdded}:{onAdded:(added:boolean)=>void}){const {view,added}=useAccounts({setup:true});useEffect(()=>onAdded(added),[added,onAdded]);return <View style={{gap:18}}>{view}</View>;}
function Actions({main,under}:{main:ReactNode;under?:ReactNode}){return <>{main}{under||<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{opacity:0}}><Button quiet disabled label="Skip for now" onPress={()=>{}}/></View>}</>;}
const pageFor=(p:CreatorProfile)=>({profile:14,niches:16,goals:17,connections:19,brand:19,voice:19,complete:14})[p.step];
export default function Onboarding(){
 // Test builds only: lynxr://onboarding?page=19 opens straight on that page.
 const asked=Number(useLocalSearchParams<{page?:string}>().page),jump=__DEV__&&[14,15,16,17,19,24,25].includes(asked)?asked:null;
 const owner=useSession()!.user.id,router=useRouter(),library=useLibrary();
 const api=useMemo(()=>productApi(client!,owner),[owner]),alive=useRef(true),lock=useRef(false);
 const [row,setRow]=useState<CreatorRow|null>(null),[profile,setProfile]=useState<CreatorProfile|null>(null),[page,setPage]=useState(14),[name,setName]=useState(''),[adult,setAdult]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false),[linked,setLinked]=useState(false);
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[api]);
 useEffect(()=>{if(jump&&!loading)setPage(jump);},[jump,loading]);
 async function load(){
  if(lock.current)return;lock.current=true;setLoading(true);setError(null);
  try{const r=await api.read(),p=readProfile(r?.data??{});if(!alive.current)return;setRow(r);setProfile(p);setName(r?.data.name??'');setAdult(!!p.eligibilityConfirmedAt);setPage(pageFor(p));setConflict(false);}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t load. Try again.');}
  finally{lock.current=false;if(alive.current)setLoading(false);}
 }
 async function save(step:OnboardingStep,nextPage:number){
  if(!profile||lock.current)return false;lock.current=true;setBusy(true);setError(null);
  try{
   const r=await api.profileSave({name,niches:profile.niches,weeklyGoal:profile.weeklyGoal,consistency:profile.consistency,...(adult?{adult:true as const}:{}),step},row?.updated_at??null);
   if(!alive.current)return false;setRow(r);setProfile(readProfile(r.data));setPage(nextPage);await library.refresh();return alive.current;
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'That didn’t save. Your answers are still here, so try again.');setConflict(e instanceof ProductConflict);}return false;}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 /** Their photo is saved the moment it is picked, so leaving here never loses it. */
 async function choosePhoto(){
  if(!profile||lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const avatar=await studioService(owner).chooseAvatar();if(!avatar||!alive.current)return;
   const r=await api.profileSave({avatar},row?.updated_at??null);if(!alive.current)return;
   setRow(r);setProfile({...profile,avatar});haptic('success');await library.refresh();
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'That photo didn’t save. Try again.');setConflict(e instanceof ProductConflict);}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function finish(){if(await save('complete',19))router.replace('/');}
 const [gathered,setGathered]=useState<readonly number[]>([]),[holding,setHolding]=useState(false);
 // A video dragged sideways would otherwise pull the whole page back with it.
 const navigation=useNavigation(),dragging=page===19;
 useEffect(()=>{navigation.setOptions({gestureEnabled:!dragging});},[navigation,dragging]);
 const blocked=loading||busy||!profile||conflict;
 useEffect(()=>{if(page===15)haptic('tap');},[page]);
 const body=()=>{
  if(loading)return <View style={scene.center} accessibilityLiveRegion="polite"><LynxrGuy size={112}/><Text style={scene.quiet}>Getting your answers…</Text></View>;
  if(!profile)return <View style={scene.center}><LynxrGuy size={112} mood="tired"/></View>;
  if(page===14)return <><Heading hint="this is what you’ll see in the app.">what should we call you?</Heading><SceneField label="Your name" value={name} onChangeText={setName} placeholder="first name is fine" maxLength={120} editable={!busy} autoCapitalize="words" autoComplete="given-name" returnKeyType="done"/><Agree label="I am 18 or older" value={adult} onChange={setAdult} disabled={busy}>I am 18 or older.</Agree></>;
  if(page===24)return <><Heading hint="head and shoulders looks best. this is you in the app.">add your picture</Heading><View style={scene.center}><Press accessibilityRole="button" accessibilityLabel={profile.avatar?'Change your picture':'Choose your picture'} disabled={blocked} onPress={()=>void choosePhoto()} style={{marginTop:40}}><Avatar photo={profile.avatar} size={220}/></Press></View></>;
  if(page===25)return <><Heading hint="link where you post. only accounts you own.">your accounts</Heading><LinkAccounts onAdded={setLinked}/></>;
  if(page===15)return <View style={scene.center}><View style={{marginBottom:20}}><MorphGuy size={148} from="awake"/></View><Text accessibilityRole="header" style={[scene.title,{textAlign:'center'}]}>hola <Text style={scene.title}>{name.trim()}</Text> 🖖</Text></View>;
  if(page===16)return <><Heading hint="pick up to 3. we write for these.">what do you make?</Heading><View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{niches.map(n=><Choice key={n} label={n} selected={profile.niches.includes(n)} disabled={busy||!profile.niches.includes(n)&&profile.niches.length>=3} onPress={()=>{haptic('tick');setProfile({...profile,niches:profile.niches.includes(n)?profile.niches.filter(v=>v!==n):[...profile.niches,n]});}}/>)}</View></>;
  if(page===17)return <><Heading hint="this is the goal we count toward. change it anytime.">how many posts a week?</Heading><Goal value={profile.weeklyGoal} disabled={busy} onChange={weeklyGoal=>setProfile({...profile,weeklyGoal})}/></>;
  return <><Heading hint="drag one into your library.">start with a video you like</Heading><Gather onHold={setHolding} added={gathered} onAdd={i=>setGathered(all=>all.includes(i)?all:[...all,i])}/></>;
 };
 function next(){if(page===14)void save('niches',24);else if(page===24)setPage(canLink?25:15);else if(page===25)setPage(15);else if(page===15)setPage(16);else if(page===16)void save('goals',17);else if(page===17){thud(1,'slam');void save('voice',19);}else void finish();}
 function back(){if(busy)return;setError(null);setPage(page===24?14:page===25?24:page===15||page===16?(canLink?25:24):page===19?17:page-1);}
 const verb=page===14?'That’s me':page===15?'Let’s go':page===16?'That’s what I make':page===17?'Set my goal':'Let’s create!';
 // Going forward is always the same button in the same place. Whatever else there is to press goes under it, and its room is kept when there is nothing.
 const actions=()=>{
  if(loading)return null;
  if(!profile)return <Actions main={<Button label="Try again" onPress={()=>void load()}/>}/>;
  const skip=()=><Button quiet label="Skip for now" disabled={blocked} onPress={next}/>;
  if(page===24)return profile.avatar?<Actions main={<Button label="Looks good" disabled={blocked} onPress={next}/>} under={<Button quiet label="Choose another" busy={busy} disabled={blocked} onPress={()=>void choosePhoto()}/>}/>:<Actions main={<Button label="Choose a photo" busy={busy} disabled={blocked} onPress={()=>void choosePhoto()}/>} under={skip()}/>;
  if(page===25)return <Actions main={<Next label="Keep going" disabled={blocked||!linked} onPress={next}/>} under={!linked&&skip()}/>;
  return <Actions main={<Next label={verb} busy={busy} disabled={blocked||page===14&&(!name.trim()||!adult)||page===16&&!profile.niches.length||page===19&&!gathered.length} onPress={next}/>} under={page===16&&!profile.niches.length&&skip()}/>;
 };
 const step=profile&&!loading?steps[page]??order.indexOf(16):undefined;
 return <Scene back={!loading&&!!profile&&page>14} onBack={back} holding={dragging?holding:undefined} progress={step?{at:step,of:order.length}:undefined} footer={<>
  <FlowError message={error}/>{conflict&&<Button secondary label="Load my latest answers" onPress={()=>void load()}/>}
  {actions()}
 </>}>{body()}</Scene>;
}
