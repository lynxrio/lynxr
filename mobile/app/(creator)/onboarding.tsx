import {HowItWorks} from '../../src/onboarding/HowItWorks';
import {haptic} from '../../src/haptics';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {View} from 'react-native';
import {useRouter,useLocalSearchParams} from 'expo-router';
import {readProfile,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import {client} from '../../src/native-client';
import {leaving} from '../../src/signed-out';
import {useLibrary} from '../../src/library';
import type {CreatorRow} from '../../src/contracts';
import {productApi,ProductConflict} from '../../src/product-api';
import {Agree,FlowError} from '../../src/redesign/ui';
import {Button,Text} from '../../src/ui';
import {Scene,Heading,SceneField,Next,LynxrGuy,scene} from '../../src/onboarding/Scene';
import {canLink,useAccounts} from '../../src/redesign/Accounts';
// The greeting at the end, and how lynxr works after it, is not a step: every bar is full by then.
const order=[14,...(canLink?[25]:[])],steps:Record<number,number>=Object.fromEntries(order.map((p,i)=>[p,i+1]));
/** The same accounts page that lives in their profile, cut down to adding one. */
function LinkAccounts({onAdded}:{onAdded:(added:boolean)=>void}){const {view,added}=useAccounts({setup:true});useEffect(()=>onAdded(added),[added,onAdded]);return <View style={{gap:18}}>{view}</View>;}
function Actions({main,under}:{main:ReactNode;under?:ReactNode}){return <>{main}{under||<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{opacity:0}}><Button quiet disabled label="Skip for now" onPress={()=>{}}/></View>}</>;}
// Someone who stopped on a step that has since gone picks up on the next one there is.
const afterName=canLink?25:15,pageFor=(p:CreatorProfile)=>({profile:14,niches:afterName,goals:15,connections:afterName,brand:15,voice:15,complete:14})[p.step];
export default function Onboarding(){
 // Test builds only: lynxr://onboarding?page=25 opens straight on that page.
 const asked=Number(useLocalSearchParams<{page?:string}>().page),jump=__DEV__&&[14,15,25].includes(asked)?asked:null;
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
   const r=await api.profileSave({name,niches:profile.niches,consistency:profile.consistency,...(adult?{adult:true as const}:{}),step},row?.updated_at??null);
   if(!alive.current)return false;setRow(r);setProfile(readProfile(r.data));setPage(nextPage);
   // Saved is saved: home must see it even when the next load doesn't get through, or it would send them back here.
   library.patch({name:r.data.name,creatorProfile:r.data.creatorProfile});await library.refresh();return alive.current;
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'That didn’t save. Your answers are still here, so try again.');setConflict(e instanceof ProductConflict);}return false;}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function finish(){if(await save('complete',15))router.replace('/');}
 const blocked=loading||busy||!profile||conflict;
 useEffect(()=>{if(page===15)haptic('tap');},[page]);
 const body=()=>{
  if(loading)return <View style={scene.center} accessibilityLiveRegion="polite"><LynxrGuy size={112}/><Text style={scene.quiet}>Getting your answers…</Text></View>;
  if(!profile)return <View style={scene.center}><LynxrGuy size={112} mood="tired"/></View>;
  if(page===14)return <><Heading hint="this is what you’ll see in the app.">what should we call you?</Heading><SceneField label="Your name" value={name} onChangeText={setName} placeholder="first name is fine" maxLength={120} editable={!busy} autoCapitalize="words" autoComplete="given-name" returnKeyType="done"/><Agree label="I am 18 or older" value={adult} onChange={setAdult} disabled={busy}>I am 18 or older.</Agree></>;
  if(page===25)return <><Heading hint="link where you post. only accounts you own.">your accounts</Heading><LinkAccounts onAdded={setLinked}/></>;
  return <HowItWorks name={name.trim()}/>;
 };
 function next(){if(page===14)void save('connections',canLink?25:15);else if(page===25)setPage(15);else void finish();}
 function back(){if(busy)return;setError(null);setPage(page!==25&&canLink?25:14);}
 const verb=page===14?'That’s me':'Let’s create!';
 // Going forward is always the same button in the same place. Whatever else there is to press goes under it, and its room is kept when there is nothing.
 const actions=()=>{
  if(loading)return null;
  const other=<Button quiet label="Use a different account" disabled={busy} onPress={()=>{leaving(true);void client!.auth.signOut({scope:'local'});}}/>;
  if(!profile)return <Actions main={<Button label="Try again" onPress={()=>void load()}/>} under={other}/>;
  const skip=()=><Button quiet label="Skip for now" disabled={blocked} onPress={next}/>;
  if(page===25)return <Actions main={<Next label="Keep going" disabled={blocked||!linked} onPress={next}/>} under={!linked&&skip()}/>;
  return <Actions main={<Next label={verb} busy={busy} disabled={blocked||page===14&&(!name.trim()||!adult)} onPress={next}/>} under={page===14&&other}/>;
 };
 const step=profile&&!loading?steps[page]??order.length:undefined;
 return <Scene back={!loading&&!!profile&&page>14} onBack={back} progress={step&&order.length>1?{at:step,of:order.length}:undefined} footer={<>
  <FlowError message={error}/>{conflict&&<Button secondary label="Load my latest answers" onPress={()=>void load()}/>}
  {actions()}
 </>}>{body()}</Scene>;
}
