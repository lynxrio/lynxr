import {DirectCaptureButton} from '../../src/studio/DirectCaptureButton';
import {ResumeWork} from '../../src/redesign/ResumeWork';
import {CreatorShowcase} from '../../src/redesign/CreatorShowcase';
import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {Redirect,useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {productApi} from '../../src/product-api';
import {socialApi,type ObservedPost} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {homeModel} from '../../src/home-model';
import {CreationButton,FlowButton,FlowError,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
const socialAvailable=process.env.EXPO_PUBLIC_APP_STORE_RELEASE!=='1';
export default function CreatorHome(){
 const owner=useSession()!.user.id,router=useRouter(),{data,error,loading,refresh}=useLibrary();
 const api=useMemo(()=>socialApi(client!,owner,backendUrl,publishableKey),[owner]);
 const evidence=useConnectedEvidence(api);
 const alive=useRef(true),lock=useRef(false);
 const [posts,setPosts]=useState<ObservedPost[]|null>(null),[metricsLoading,setMetricsLoading]=useState(true),[metricsError,setMetricsError]=useState<string|null>(null),[actionError,setActionError]=useState<string|null>(null),[busy,setBusy]=useState(false);
 async function loadMetrics(){if(!socialAvailable){setMetricsLoading(false);return;}setMetricsLoading(true);try{const rows=await api.posts();if(alive.current){setPosts(rows);setMetricsError(null);}}catch(e){if(alive.current)setMetricsError(e instanceof Error?e.message:'Video observations are unavailable.');}finally{if(alive.current)setMetricsLoading(false);}}
 useEffect(()=>{alive.current=true;void loadMetrics();return()=>{alive.current=false;};},[api]);
 let model:ReturnType<typeof homeModel>|null=null,profileError:string|null=null;
 try{if(data)model=homeModel(data,posts);}catch(e){profileError=e instanceof Error?e.message:'Your profile is unavailable.';}
 async function action(id:string,state:'saved'|'dismissed'|null){
  if(lock.current)return;lock.current=true;setBusy(true);setActionError(null);
  try{const product=productApi(client!,owner),row=await product.read();await product.sourceAction(id,state,row?.updated_at??null);await refresh();}catch(e){if(alive.current)setActionError(e instanceof Error?e.message:'Couldn’t save this source action.');}finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function view(url:string){try{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});}catch{if(alive.current)setActionError('Couldn’t open the original source. Try again.');}}
 if(!loading&&data&&model&&!model.profile.completedAt)return <Redirect href="/onboarding"/>;
 return <FlowScreen avatar={model?.profile.avatar} onProfile={()=>router.push('/settings')} title={model?.name?`Hey, ${model.name}.`:'Your next idea starts here.'} detail="Your creator workspace." footer={<View style={flowStyles.row}><View style={{flex:1}}><FlowButton secondary label="Library" onPress={()=>router.push('/library')}/></View><View style={{flex:1}}><FlowButton secondary label="Brands" onPress={()=>router.push('/brands')}/></View><View style={{flex:1}}><FlowButton secondary label="Profile" onPress={()=>router.push('/settings')}/></View></View>}>
  <FlowError message={error||profileError}/>{loading&&!data&&<FlowText>Loading your workspace…</FlowText>}
  <CreationButton onPress={()=>router.push('/create')}/>
  <DirectCaptureButton key={owner}/>
  <ResumeWork key={owner+':resume'} owner={owner}/>
  {model&&!model.profile.completedAt&&<View style={flowStyles.card}><FlowText>{data?.creatorProfile?'Pick up where you left off.':'Make Lynxr yours.'}</FlowText><FlowButton label={data?.creatorProfile?'Resume creator setup':'Set up your creator profile'} onPress={()=>router.push('/onboarding')}/></View>}
  <View style={flowStyles.row}><View style={{flex:1}}><FlowButton secondary label="Share inbox" onPress={()=>router.push('/inbox')}/></View><View style={{flex:1}}><FlowButton secondary label="Studio projects" onPress={()=>router.push('/projects')}/></View></View>
  {model&&<View style={flowStyles.card}><FlowText>{model.target?`Weekly posting goal · ${model.target}`:'Choose your weekly posting goal in creator setup.'}</FlowText><FlowText>{model.observedThisWeek===null?'Posting progress is unavailable.':`${model.observedThisWeek} tracked publications this week (UTC).`}</FlowText>{model.streakWeeks!==null&&<FlowText quiet>{model.streakWeeks} consecutive weeks meeting your goal in tracked history.</FlowText>}<FlowText quiet>Based on available account observations, not all activity on the platform.{model.capped?' Latest 200 publications only; streak is unavailable.':''}</FlowText>{model.pending>0&&<FlowButton secondary label={`${model.pending} reference analyses pending`} onPress={()=>router.push('/library')}/>}</View>}
  {socialAvailable&&<View style={flowStyles.card}><FlowError message={metricsError||evidence.error}/>{metricsLoading&&<FlowText quiet>Loading account observations…</FlowText>}<FlowButton secondary label="Manage account connections" onPress={()=>router.push('/connections')}/><FlowButton secondary label="Refresh observations" disabled={metricsLoading||evidence.loading} onPress={()=>{void loadMetrics();void evidence.refresh();}}/></View>}
  <FlowError message={actionError}/>
  {data&&<CreatorShowcase key={owner} owner={owner} data={data} records={evidence.records} view={url=>void view(url)} busy={busy} action={(id,state)=>void action(id,state)}/>}
  <FlowButton secondary label="Refresh workspace" disabled={loading} onPress={()=>void refresh()}/>
 </FlowScreen>;
}
