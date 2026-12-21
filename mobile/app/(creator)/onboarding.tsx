import {useEffect,useMemo,useRef,useState} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {niches,readProfile,type CreatorProfile,type OnboardingStep} from '../../../shared/creator-profile';
import {useSession} from '../../src/auth';
import {client} from '../../src/native-client';
import {useLibrary} from '../../src/library';
import type {CreatorRow} from '../../src/contracts';
import {productApi,ProductConflict} from '../../src/product-api';
import {FlowButton,FlowError,Choice} from '../../src/redesign/ui';
import {Scene,Heading,SceneField,Next,LynxrGuy,scene,pink} from '../../src/onboarding/Scene';
import {studioService} from '../../src/studio/service';
import {openRecordingProject} from '../../src/studio/open-project';
import {practiceScript} from '../../src/onboarding/practice';
const colors=['#EE95CD','#FF5B3A','#F4D23C','#79BDFF'];
const pageFor=(p:CreatorProfile)=>({profile:14,niches:16,goals:17,connections:18,brand:18,voice:19,complete:14})[p.step];
export default function Onboarding(){
 const owner=useSession()!.user.id,router=useRouter(),library=useLibrary();
 const api=useMemo(()=>productApi(client!,owner),[owner]),alive=useRef(true),lock=useRef(false);
 const [row,setRow]=useState<CreatorRow|null>(null),[profile,setProfile]=useState<CreatorProfile|null>(null),[page,setPage]=useState(14),[name,setName]=useState(''),[adult,setAdult]=useState(false),[brand,setBrand]=useState(''),[brandID]=useState(randomUUID);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false);
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[api]);
 const savedBrands=Array.isArray(row?.data.brands)?row.data.brands as {id:string;name?:string}[]:[];
 async function load(){
  if(lock.current)return;lock.current=true;setLoading(true);setError(null);
  try{const r=await api.read(),p=readProfile(r?.data??{});if(!alive.current)return;setRow(r);setProfile(p);setName(r?.data.name??'');setAdult(!!p.eligibilityConfirmedAt);setPage(pageFor(p));setConflict(false);}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Couldn’t load your saved setup. Try again.');}
  finally{lock.current=false;if(alive.current)setLoading(false);}
 }
 async function save(step:OnboardingStep,nextPage:number,includeBrand=false){
  if(!profile||lock.current)return false;lock.current=true;setBusy(true);setError(null);
  try{
   const existing=includeBrand&&brand.trim()?savedBrands.find(b=>typeof b?.name==='string'&&b.name.trim().toLowerCase()===brand.trim().toLowerCase()):null;
   const newBrand=includeBrand&&brand.trim()&&!existing?{id:brandID,create:true,fields:{name:brand.trim(),niche:profile.niches.join(', ')}}:undefined;
   const r=await api.profileSave({name,niches:profile.niches,weeklyGoal:profile.weeklyGoal,consistency:profile.consistency,...(adult?{adult:true as const}:{}),step},row?.updated_at??null,newBrand);
   if(!alive.current)return false;setRow(r);setProfile(readProfile(r.data));setPage(nextPage);await library.refresh();return alive.current;
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'Couldn’t save your setup. Your draft is retained.');setConflict(e instanceof ProductConflict);}return false;}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function finish(destination:'create'|'home'|'practice'){
  if(!await save('complete',23))return;
  if(destination!=='practice'){router.replace(destination==='create'?'/create':'/');return;}
  lock.current=true;setBusy(true);setError(null);
  try{const p=await openRecordingProject({owner,job:practiceScript,title:practiceScript.title!,api:studioService(owner),isCurrent:()=>alive.current,id:randomUUID,now:new Date().toISOString()});if(alive.current)router.replace({pathname:'/studio/[project]',params:{project:p.id}});}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Native practice is unavailable. Your setup is saved; continue to your workspace.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const blocked=loading||busy||!profile||conflict;
 const body=()=>{
  if(loading)return <Text style={scene.quiet}>Loading your saved setup…</Text>;
  if(!profile)return <FlowButton label="Retry loading setup" onPress={()=>void load()}/>;
  if(page===14)return <><Heading>what should we call you?</Heading><SceneField label="Your name" value={name} onChangeText={setName} placeholder="your name" maxLength={120} editable={!busy} autoCapitalize="words"/><View style={[scene.row,{justifyContent:'flex-start'}]}><Switch accessibilityLabel="I am 18 or older" value={adult} onValueChange={setAdult} disabled={busy}/><Text style={scene.quiet}>I am 18 or older.</Text></View><View style={{flex:1}}/></>;
  if(page===15)return <View style={scene.center}><LynxrGuy size={145}/><Text style={[scene.title,{textAlign:'center'}]}>hola {name} 🖖</Text><Text style={scene.quiet}>3 quick ones, then you film something</Text></View>;
  if(page===16)return <><Text style={[scene.quiet,{textAlign:'center'}]}>1 of 3</Text><Heading hint="pick up to 3">what do you make?</Heading><View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{niches.map(n=><Choice key={n} label={n} selected={profile.niches.includes(n)} disabled={busy||!profile.niches.includes(n)&&profile.niches.length>=3} onPress={()=>setProfile({...profile,niches:profile.niches.includes(n)?profile.niches.filter(v=>v!==n):[...profile.niches,n]})}/>)}</View><Text style={[scene.text,{color:'#B62CA5',textAlign:'center'}]}>{profile.niches.join(' + ')}</Text><View style={{flex:1}}/></>;
  if(page===17)return <><Text style={[scene.quiet,{textAlign:'center'}]}>2 of 3</Text><Heading hint="this is your weekly posting goal.">how many posts a week?</Heading><View style={scene.center}><View style={scene.row}><Pressable accessibilityRole="button" accessibilityLabel="Decrease weekly goal" disabled={busy||profile.weeklyGoal<=1} onPress={()=>setProfile({...profile,weeklyGoal:profile.weeklyGoal-1})} style={{padding:18,borderRadius:30,backgroundColor:'#EFEEEA'}}><Text style={scene.title}>−</Text></Pressable><Text accessibilityLabel={`Weekly goal ${profile.weeklyGoal}`} style={[scene.display,{fontSize:136,lineHeight:155,color:'#B62CA5',textAlign:'center',minWidth:144}]}>{profile.weeklyGoal}</Text><Pressable accessibilityRole="button" accessibilityLabel="Increase weekly goal" disabled={busy||profile.weeklyGoal>=21} onPress={()=>setProfile({...profile,weeklyGoal:profile.weeklyGoal+1})} style={{padding:18,borderRadius:30,backgroundColor:'#EFEEEA'}}><Text style={scene.title}>+</Text></Pressable></View><Text style={[scene.text,{color:'#B62CA5'}]}>{profile.weeklyGoal} a week · consistent era</Text></View></>;
  if(page===18)return <><Text style={[scene.quiet,{textAlign:'center'}]}>3 of 3</Text><Heading hint="we’ll write in their voice. add more later">working with a brand rn?</Heading><SceneField label="Brand name" placeholder="brand name" value={brand} onChangeText={setBrand} maxLength={120} editable={!busy}/>{!!savedBrands.length&&<Text style={scene.quiet}>Your existing brands are already saved. Add another, or skip.</Text>}<View style={{flex:1}}/><FlowButton secondary label="Not yet, skip" disabled={blocked} onPress={()=>void save('voice',19)}/></>;
  if(page===19||page===20)return <><Text style={[scene.quiet,{textAlign:'center'}]}>how lynxr works</Text><Heading>start from a video{ '\n'}that inspires you</Heading><View style={scene.center}><Pressable accessibilityRole="button" accessibilityLabel="See reference example" onPress={()=>setPage(page===19?20:21)} style={{width:188,height:250,borderRadius:24,borderWidth:2,borderStyle:page===19?'dashed':'solid',borderColor:page===19?'#A8A29C':pink,alignItems:'center',justifyContent:'center',backgroundColor:page===20?'#79BDFF':'transparent'}}><Text style={scene.text}>{page===19?'tap a clip':'▶  reference'}</Text></Pressable><View style={{flexDirection:'row',gap:14}}>{['hook','idea','story'].map((label,i)=><Pressable key={label} accessibilityRole="button" accessibilityLabel={`Reference example ${label}`} onPress={()=>setPage(20)} style={{width:80,height:100,borderRadius:16,backgroundColor:colors[i],alignItems:'center',justifyContent:'center',transform:[{rotate:`${(i-1)*7}deg`}]}}><Text style={scene.text}>{label}</Text></Pressable>)}</View><Text style={[scene.quiet,{textAlign:'center'}]}>Tutorial illustration. Your own reference is added next.</Text></View></>;
  if(page===21)return <><Text style={[scene.quiet,{textAlign:'center'}]}>how lynxr works</Text><Heading>we break it into beats,{ '\n'}written for you</Heading>{[['hook','give them a reason to stop'],['problem','show what needs to change'],['idea','make your point in your own voice'],['payoff','leave them with something useful']].map(([label,text],i)=><View key={label} style={{padding:18,borderRadius:16,gap:6,backgroundColor:colors[i],transform:[{rotate:i%2?'2deg':'-2deg'}]}}><Text style={[scene.quiet,{color:'#141412',textAlign:'center'}]}>{label}</Text><Text style={[scene.text,{fontWeight:'700',textAlign:'center'}]}>{text}</Text></View>)}<Text style={scene.quiet}>An authored example of a script’s structure.</Text></>;
  if(page===22)return <View style={scene.center}><LynxrGuy size={145}/><Heading>one beat at a time.</Heading><Text style={[scene.text,{textAlign:'center'}]}>A prompt above your camera. Your own words. As many takes as you need.</Text><FlowButton label="Try the native camera" disabled={blocked} busy={busy} onPress={()=>void finish('practice')}/><Text style={[scene.quiet,{textAlign:'center'}]}>Opens a local practice project in Creator Studio. Camera access is requested there. Nothing is uploaded or posted.</Text></View>;
  return <View style={scene.center}><Text style={[scene.display,{fontSize:118,lineHeight:140}]}>DAY 1</Text><LynxrGuy size={130}/><Text style={[scene.title,{textAlign:'center'}]}>that’s the whole thing</Text><Text style={[scene.text,{textAlign:'center'}]}>your first one starts now.</Text><Text style={scene.quiet}>Your goal: {profile.weeklyGoal} posts a week. No posts recorded yet.</Text></View>;
 };
 function next(){if(page===14)void save('niches',15);else if(page===15)setPage(16);else if(page===16)void save('goals',17);else if(page===17)void save('brand',18);else if(page===18)void save('voice',19,true);else setPage(page+1);}
 return <Scene pinkPage={page===23} back={page>14} onBack={()=>{if(!busy){setError(null);setPage(page===16?14:page===19?18:page-1);}}} label={page>=19?'how lynxr works':'lynxr'} footer={<>
  <FlowError message={error}/>{conflict&&<FlowButton secondary label="Reload latest saved setup" onPress={()=>void load()}/>}
  {page===23?<><FlowButton label="Paste my first link" disabled={blocked} busy={busy} onPress={()=>void finish('create')}/><FlowButton secondary label="Open my workspace" disabled={blocked} onPress={()=>void finish('home')}/></>:<Next label={page===22?'Skip practice and continue':'Save and continue'} busy={busy} disabled={blocked||page===14&&(!name.trim()||!adult)} onPress={next}/>}
 </>}>{body()}</Scene>;
}
