import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {productApi} from '../../src/product-api';
import {socialApi,type ObservedPost} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {ConnectedEvidence} from '../../src/redesign/ConnectedEvidence';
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
 useFocusEffect(useCallback(()=>{if(!loading&&data&&model&&!model.profile.completedAt)router.replace('/onboarding');},[loading,data,router]));
 async function action(id:string,state:'saved'|'dismissed'|null){
  if(lock.current)return;lock.current=true;setBusy(true);setActionError(null);
  try{const product=productApi(client!,owner),row=await product.read();await product.sourceAction(id,state,row?.updated_at??null);await refresh();}catch(e){if(alive.current)setActionError(e instanceof Error?e.message:'Couldn’t save this source action.');}finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function view(url:string){try{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});}catch{if(alive.current)setActionError('Couldn’t open the original source. Try again.');}}
 return <FlowScreen avatar={model?.profile.avatar} onProfile={()=>router.push('/settings')} title={model?.name?`Hey, ${model.name}.`:'Your next idea starts here.'} detail="Your creator workspace." footer={<View style={flowStyles.row}><View style={{flex:1}}><FlowButton secondary label="Library" onPress={()=>router.push('/library')}/></View><View style={{flex:1}}><FlowButton secondary label="Brands" onPress={()=>router.push('/brands')}/></View><View style={{flex:1}}><FlowButton secondary label="Profile" onPress={()=>router.push('/settings')}/></View></View>}>
  <FlowError message={error||profileError}/>{loading&&!data&&<FlowText>Loading your workspace…</FlowText>}
  <CreationButton onPress={()=>router.push('/create')}/>
  {model&&!model.profile.completedAt&&<View style={flowStyles.card}><FlowText>{data?.creatorProfile?'Pick up where you left off.':'Make Lynxr yours.'}</FlowText><FlowButton label={data?.creatorProfile?'Resume creator setup':'Set up your creator profile'} onPress={()=>router.push('/onboarding')}/></View>}
  <View style={flowStyles.row}><View style={{flex:1}}><FlowButton secondary label="Share inbox" onPress={()=>router.push('/inbox')}/></View><View style={{flex:1}}><FlowButton secondary label="Studio projects" onPress={()=>router.push('/projects')}/></View></View>
  {model&&<View style={flowStyles.card}><FlowText>{model.target?`Weekly posting goal · ${model.target}`:'Choose your weekly posting goal in creator setup.'}</FlowText><FlowText>{model.observedThisWeek===null?'Posting progress is unavailable.':`${model.observedThisWeek} tracked publications this week (UTC).`}</FlowText>{model.streakWeeks!==null&&<FlowText quiet>{model.streakWeeks} consecutive weeks meeting your goal in tracked history.</FlowText>}<FlowText quiet>Based on available account observations, not all activity on the platform.{model.capped?' Latest 200 publications only; streak is unavailable.':''}</FlowText>{model.pending>0&&<FlowButton secondary label={`${model.pending} reference analyses pending`} onPress={()=>router.push('/library')}/>}</View>}
  {socialAvailable&&<View style={flowStyles.card}><FlowText>Recent published videos</FlowText><FlowError message={metricsError}/>{metricsLoading&&<FlowText quiet>Loading account observations…</FlowText>}{posts?.length===0&&!metricsError&&<FlowText quiet>No tracked videos yet. Connect and authorize your own accounts to start collecting observations.</FlowText>}{model?.recent?.map(p=><View key={p.id} style={{gap:8,borderTopWidth:1,borderColor:'#DEDAD5',paddingTop:12}}><FlowText>{p.caption||`${p.platform} video`}</FlowText><FlowText quiet>{p.views===null?'Views unavailable':`${p.views.toLocaleString()} views`} · {p.likes===null?'Likes unavailable':`${p.likes.toLocaleString()} likes`}</FlowText><FlowText quiet>Lynxr {p.origin==='tracked'?'account tracking':'submitted-link'} snapshot · {p.metrics_at?new Date(p.metrics_at).toLocaleString():'observation time unavailable'}</FlowText><FlowButton secondary label="View original video" onPress={()=>void view(p.url)}/></View>)}<FlowButton secondary label="Manage account connections" onPress={()=>router.push('/connections')}/><FlowButton secondary label="Refresh observations" disabled={metricsLoading} onPress={()=>void loadMetrics()}/></View>}
  <FlowError message={actionError}/>
  <ConnectedEvidence {...evidence} busy={busy} refresh={()=>void evidence.refresh()} view={url=>void view(url)} create={url=>router.push({pathname:'/create',params:{url}})}/>
  <FlowText>Reference ideas from your library</FlowText>{model?.sources.length===0&&<FlowText quiet>Save a video from the share sheet or paste a reference link to begin. Recommendations need real source evidence.</FlowText>}
  {model?.sources.slice(0,5).map(s=><View style={flowStyles.card} key={s.id}><FlowText>{s.title}</FlowText>{s.hook&&<><FlowText quiet>{s.hookKind}</FlowText><FlowText>{s.hook}</FlowText></>}<FlowButton secondary label="Watch reference" onPress={()=>void view(s.url)}/><FlowButton label="Create from reference" onPress={()=>router.push({pathname:'/create',params:{url:s.url}})}/><View style={flowStyles.row}><FlowButton secondary label={s.state==='saved'?'Unsave':'Save'} disabled={busy} onPress={()=>void action(s.id,s.state==='saved'?null:'saved')}/><FlowButton secondary label="Dismiss" disabled={busy} onPress={()=>void action(s.id,'dismissed')}/></View></View>)}
  <FlowButton secondary label="Refresh workspace" disabled={loading} onPress={()=>void refresh()}/>
 </FlowScreen>;
}
