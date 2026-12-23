import {MorphGuy} from '../../src/onboarding/MorphGuy';
import {Avatar} from '../../src/redesign/Avatar';
import {haptic,thud} from '../../src/haptics';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Animated,View,useWindowDimensions} from 'react-native';
import {useRouter,useLocalSearchParams,useNavigation} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {niches,readProfile,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import {client} from '../../src/native-client';
import {useLibrary} from '../../src/library';
import type {CreatorRow} from '../../src/contracts';
import {productApi,ProductConflict} from '../../src/product-api';
import {Agree,Choice,FlowError} from '../../src/redesign/ui';
import {Button,Icon,Loud,Press,Text,color,styles} from '../../src/ui';
import {beatColors,desktop} from '../../src/theme';
import {settle,useReducedMotion} from '../../src/motion';
import {Gather} from '../../src/onboarding/Gather';
import {Goal} from '../../src/onboarding/Goal';
import {Scene,Heading,SceneField,Next,LynxrGuy,scene} from '../../src/onboarding/Scene';
import {studioService} from '../../src/studio/service';
import {openRecordingProject} from '../../src/studio/open-project';
import {canLink,useAccounts} from '../../src/redesign/Accounts';
import {practiceScript} from '../../src/onboarding/practice';
// The count is fixed from the first screen; the greeting and the finish are not steps.
const order=[14,24,...(canLink?[25]:[]),16,17,18,19,21,22],steps:Record<number,number>=Object.fromEntries(order.map((p,i)=>[p,i+1]));
const beats=[['hook','give them a reason to stop'],['problem','show what needs to change'],['idea','make your point your way'],['payoff','leave them with something useful']] as const;
const demo=['say your line.','mess up? say it again.','we keep the best take.'],demoRow=58;
/** The prompter showing itself: each line comes into focus under the lens. */
function PrompterDemo(){
 const reduced=useReducedMotion(),at=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  if(reduced){at.setValue(0);return;}
  const to=(toValue:number,delay:number)=>Animated.timing(at,{toValue,delay,duration:700,easing:settle,useNativeDriver:true,isInteraction:false});
  const run=Animated.loop(Animated.sequence([to(1,1700),to(2,1900),to(0,2600)]));run.start();return()=>run.stop();
 },[at,reduced]);
 return <View accessible accessibilityLabel={demo.join(' ')} style={{alignSelf:'stretch',height:demoRow*3+60,borderRadius:26,backgroundColor:desktop.camera,overflow:'hidden'}}>
  <View style={{width:12,height:12,borderRadius:6,alignSelf:'center',marginTop:16,marginBottom:12,backgroundColor:desktop.onCamera,opacity:0.28}}/>
  <Animated.View style={{transform:[{translateY:at.interpolate({inputRange:[0,2],outputRange:[0,-demoRow*2]})}]}}>
   {demo.map((line,i)=><Animated.View key={line} style={{height:demoRow,justifyContent:'center',paddingHorizontal:18,opacity:reduced?1:at.interpolate({inputRange:[i-1,i,i+1],outputRange:[0.28,1,0],extrapolate:'clamp'})}}>
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{fontSize:25,fontWeight:'700',letterSpacing:-0.5,textAlign:'center',color:desktop.onCamera}}>{line}</Text>
   </Animated.View>)}
  </Animated.View>
 </View>;
}
/** The same accounts page that lives in their profile, cut down to adding one. */
function LinkAccounts({onAdded}:{onAdded:(added:boolean)=>void}){const {view,added}=useAccounts({setup:true});useEffect(()=>onAdded(added),[added,onAdded]);return <View style={{gap:18}}>{view}</View>;}
const pageFor=(p:CreatorProfile)=>({profile:14,niches:16,goals:17,connections:18,brand:18,voice:19,complete:14})[p.step];
export default function Onboarding(){
 // Test builds only: lynxr://onboarding?page=19 opens straight on that page.
 const asked=Number(useLocalSearchParams<{page?:string}>().page),jump=__DEV__&&asked>=14&&asked<=25?asked:null;
 const owner=useSession()!.user.id,router=useRouter(),library=useLibrary(),{width}=useWindowDimensions();
 const api=useMemo(()=>productApi(client!,owner),[owner]),alive=useRef(true),lock=useRef(false);
 const [row,setRow]=useState<CreatorRow|null>(null),[profile,setProfile]=useState<CreatorProfile|null>(null),[page,setPage]=useState(14),[name,setName]=useState(''),[adult,setAdult]=useState(false),[brand,setBrand]=useState(''),[brandID]=useState(randomUUID);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false),[linked,setLinked]=useState(false);
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[api]);
 useEffect(()=>{if(jump&&!loading)setPage(jump);},[jump,loading]);
 const savedBrands=Array.isArray(row?.data.brands)?row.data.brands as {id:string;name?:string}[]:[];
 async function load(){
  if(lock.current)return;lock.current=true;setLoading(true);setError(null);
  try{const r=await api.read(),p=readProfile(r?.data??{});if(!alive.current)return;setRow(r);setProfile(p);setName(r?.data.name??'');setAdult(!!p.eligibilityConfirmedAt);setPage(pageFor(p));setConflict(false);}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t load. Try again.');}
  finally{lock.current=false;if(alive.current)setLoading(false);}
 }
 async function save(step:OnboardingStep,nextPage:number,includeBrand=false){
  if(!profile||lock.current)return false;lock.current=true;setBusy(true);setError(null);
  try{
   const existing=includeBrand&&brand.trim()?savedBrands.find(b=>typeof b?.name==='string'&&b.name.trim().toLowerCase()===brand.trim().toLowerCase()):null;
   const newBrand=includeBrand&&brand.trim()&&!existing?{id:brandID,create:true,fields:{name:brand.trim(),niche:profile.niches.join(', ')}}:undefined;
   const r=await api.profileSave({name,niches:profile.niches,weeklyGoal:profile.weeklyGoal,consistency:profile.consistency,...(adult?{adult:true as const}:{}),step},row?.updated_at??null,newBrand);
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
 async function finish(destination:'create'|'home'|'practice'){
  if(!await save('complete',23))return;
  if(destination!=='practice'){router.replace(destination==='create'?'/create':'/');return;}
  lock.current=true;setBusy(true);setError(null);
  try{const p=await openRecordingProject({owner,job:practiceScript,title:practiceScript.title!,api:studioService(owner),isCurrent:()=>alive.current,id:randomUUID,now:new Date().toISOString()});if(alive.current)router.replace({pathname:'/studio/[project]',params:{project:p.id}});}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'The camera practice didn’t open. Your answers are saved, so keep going.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const [gathered,setGathered]=useState<readonly number[]>([]),[holding,setHolding]=useState(false);
 // A video dragged sideways would otherwise pull the whole page back with it.
 const navigation=useNavigation(),dragging=page===19||page===20;
 useEffect(()=>{navigation.setOptions({gestureEnabled:!dragging});},[navigation,dragging]);
 const blocked=loading||busy||!profile||conflict;
 useEffect(()=>{if(page===23)haptic('reward');else if(page===15)haptic('tap');},[page]);
 const body=()=>{
  if(loading)return <View style={scene.center} accessibilityLiveRegion="polite"><LynxrGuy size={112}/><Text style={scene.quiet}>Getting your answers…</Text></View>;
  if(!profile)return <View style={scene.center}><LynxrGuy size={112} mood="tired"/></View>;
  if(page===14)return <><Heading hint="this is what you’ll see in the app.">what should we call you?</Heading><SceneField label="Your name" value={name} onChangeText={setName} placeholder="first name is fine" maxLength={120} editable={!busy} autoCapitalize="words" autoComplete="given-name" returnKeyType="done"/><Agree label="I am 18 or older" value={adult} onChange={setAdult} disabled={busy}>I am 18 or older.</Agree></>;
  if(page===24)return <><Heading hint="head and shoulders looks best. this is you in the app.">add your picture</Heading><View style={scene.center}><Press accessibilityRole="button" accessibilityLabel={profile.avatar?'Change your picture':'Choose your picture'} disabled={blocked} onPress={()=>void choosePhoto()} style={{marginTop:40}}><Avatar photo={profile.avatar} size={220}/></Press></View></>;
  if(page===25)return <><Heading hint="link where you post. only accounts you own.">your accounts</Heading><LinkAccounts onAdded={setLinked}/></>;
  if(page===15)return <View style={scene.center}><View style={{marginBottom:20}}><MorphGuy size={148} from="awake"/></View><Text accessibilityRole="header" style={[scene.title,{textAlign:'center'}]}>hola <Text style={scene.title}>{name.trim()}</Text> 🖖</Text><Text style={scene.quiet}>3 quick ones, then you film something.</Text></View>;
  if(page===16)return <><Heading hint="pick up to 3. we write for these.">what do you make?</Heading><View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{niches.map(n=><Choice key={n} label={n} selected={profile.niches.includes(n)} disabled={busy||!profile.niches.includes(n)&&profile.niches.length>=3} onPress={()=>{haptic('tick');setProfile({...profile,niches:profile.niches.includes(n)?profile.niches.filter(v=>v!==n):[...profile.niches,n]});}}/>)}</View></>;
  if(page===17)return <><Heading hint="this is the goal we count toward. change it anytime.">how many posts a week?</Heading><Goal value={profile.weeklyGoal} disabled={busy} onChange={weeklyGoal=>setProfile({...profile,weeklyGoal})}/></>;
  if(page===18)return <><Heading hint="we’ll write in their voice. you can add more later.">working with a brand rn?</Heading><SceneField label="Brand name" placeholder="who’s it for?" value={brand} onChangeText={setBrand} maxLength={120} editable={!busy} returnKeyType="done"/>{!!savedBrands.length&&<Text style={scene.quiet}>your other brands are already saved.</Text>}</>;
  if(page===19||page===20)return <><Heading hint="drag one into your library.">start with a video you like</Heading><Gather onHold={setHolding} added={gathered} onAdd={i=>setGathered(all=>all.includes(i)?all:[...all,i])}/></>;
  if(page===21)return <><Heading hint="this one’s an example.">we break it into beats, written for you</Heading><View style={{gap:10}}>{beats.map(([label,text],i)=><View key={label} style={{paddingHorizontal:20,paddingVertical:16,borderRadius:20,gap:2,backgroundColor:beatColors[i]}}><Text style={[styles.mono,{color:color.ink,fontWeight:'600'}]}>{label}</Text><Text style={[scene.text,{fontWeight:'700'}]}>{text}</Text></View>)}</View></>;
  if(page===22)return <><Heading hint="the words sit under your lens and follow your voice.">read it. mess up. keep going.</Heading><View style={scene.center}><PrompterDemo/><Text style={[scene.quiet,{textAlign:'center'}]}>we’ll ask to use your camera and mic. practice stays on this iPhone.</Text></View></>;
  return <View style={[scene.center,{gap:26}]}><LynxrGuy size={136}/><Loud accessibilityRole="header" size={Math.min(120,width*0.25)} numberOfLines={1}>day 1</Loud><View style={{gap:4}}><Text style={[styles.h2,{textAlign:'center'}]}>your first one starts now.</Text><Text style={[scene.quiet,{textAlign:'center'}]}>{profile.weeklyGoal} {profile.weeklyGoal===1?'post':'posts'} a week. that’s the plan.</Text></View></View>;
 };
 function next(){if(page===14)void save('niches',24);else if(page===24)setPage(canLink?25:15);else if(page===25)setPage(15);else if(page===15)setPage(16);else if(page===16)void save('goals',17);else if(page===17){thud(1,'slam');void save('brand',18);}else if(page===18)void save('voice',19,true);else setPage(page===19?21:page+1);}
 function back(){if(busy)return;setError(null);setPage(page===24?14:page===25?24:page===15||page===16?(canLink?25:24):page===21?19:page===20?18:page-1);}
 const verb=page===14?'That’s me':page===15?'Let’s go':page===16?'That’s what I make':page===17?'Set my goal':page===18?'Add brand':page===21?'Got it':'Makes sense';
 const actions=()=>{
  if(loading)return null;
  if(!profile)return <Button label="Try again" onPress={()=>void load()}/>;
  if(page===24)return profile.avatar?<><Button label="Looks good" disabled={blocked} onPress={next}/><Button quiet label="Choose another" busy={busy} disabled={blocked} onPress={()=>void choosePhoto()}/></>:<><Button label="Choose a photo" busy={busy} disabled={blocked} onPress={()=>void choosePhoto()}/><Button quiet label="Skip for now" disabled={blocked} onPress={next}/></>;
  if(page===25)return linked?<Next label="Keep going" disabled={blocked} onPress={next}/>:<Button quiet label="Skip for now" disabled={blocked} onPress={next}/>;
  if(page===22)return <><Button label="Try the camera" disabled={blocked} busy={busy} onPress={()=>void finish('practice')}/><Button quiet label="Skip for now" accessibilityLabel="Skip practice and continue" disabled={blocked} onPress={next}/></>;
  if(page===23)return <><Button label="Paste my first video" disabled={blocked} busy={busy} onPress={()=>void finish('create')}/><Button quiet label="Look around first" disabled={blocked} onPress={()=>void finish('home')}/></>;
  return <><Next label={verb} busy={busy} disabled={blocked||page===14&&(!name.trim()||!adult)||page===16&&!profile.niches.length||page===18&&!brand.trim()||(page===19||page===20)&&!gathered.length} onPress={next}/>{page===16&&!profile.niches.length&&<Button quiet label="Skip for now" disabled={blocked} onPress={next}/>}{page===18&&<Button quiet label="Not yet, skip" disabled={blocked} onPress={()=>void save('voice',19)}/>}</>;
 };
 const step=profile&&!loading?steps[page===20?19:page]:undefined;
 return <Scene back={!loading&&!!profile&&page>14} onBack={back} holding={dragging?holding:undefined} progress={step?{at:step,of:order.length}:undefined} footer={<>
  <FlowError message={error}/>{conflict&&<Button secondary label="Load my latest answers" onPress={()=>void load()}/>}
  {actions()}
 </>}>{body()}</Scene>;
}
