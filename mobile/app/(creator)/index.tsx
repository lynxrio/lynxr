import {Sheet} from '../../src/redesign/Sheet';
import {Library} from './library';
import {Settings} from './settings';
import {Pager} from '../../src/redesign/Pager';
import {arrive,Emerge} from '../../src/redesign/Arrive';
import {Offline} from '../../src/redesign/Offline';
import {PasteBox} from '../../src/redesign/PasteBox';
import {StreakGrid} from '../../src/redesign/StreakGrid';
import {Suggested} from '../../src/redesign/Suggested';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {Redirect,useFocusEffect,useRouter} from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import {useSession} from '../../src/auth';
import {haptic} from '../../src/haptics';
import {useLibrary} from '../../src/library';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {productApi} from '../../src/product-api';
import {socialApi,type ObservedPost} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {offerWin} from '../../src/redesign/win';
import {bigWins,filmedVideos,homeModel,postedVideos,postingWeek,type HomeVideo} from '../../src/home-model';
import {studioService} from '../../src/studio/service';
import type {Project} from '../../src/studio/model';
import {FlowButton,FlowError} from '../../src/redesign/ui';
import {NavigationRow,Screen,Text,styles} from '../../src/ui';
const socialAvailable=process.env.EXPO_PUBLIC_APP_STORE_RELEASE!=='1';
/** Profile, library and home, side by side. */
export default function Pages(){return <Pager>{{profile:<Settings/>,library:<Library/>,home:<CreatorHome/>}}</Pager>;}
function CreatorHome(){
 const owner=useSession()!.user.id,router=useRouter(),{data,error,loading,refresh}=useLibrary();
 const api=useMemo(()=>socialApi(client!,owner,backendUrl,publishableKey),[owner]);
 const evidence=useConnectedEvidence(api);
 const alive=useRef(true),lock=useRef(false);
 const [posts,setPosts]=useState<ObservedPost[]|null>(null),[metricsLoading,setMetricsLoading]=useState(true),[metricsError,setMetricsError]=useState<string|null>(null),[actionError,setActionError]=useState<string|null>(null),[busy,setBusy]=useState(false);
 async function loadMetrics(){if(!socialAvailable){setMetricsLoading(false);return;}setMetricsLoading(true);try{const rows=await api.posts();if(alive.current){setPosts(rows);setMetricsError(null);}}catch(e){if(alive.current)setMetricsError(e instanceof Error?e.message:'Your post numbers aren’t loading right now.');}finally{if(alive.current)setMetricsLoading(false);}}
 useEffect(()=>{alive.current=true;void loadMetrics();return()=>{alive.current=false;};},[api]);
 const studio=useMemo(()=>studioService(owner),[owner]),[projects,setProjects]=useState<Project[]>([]),[projectsError,setProjectsError]=useState(false),[projectsSeen,setProjectsSeen]=useState(false);
 useFocusEffect(useCallback(()=>{let active=true;void studio.list().then(all=>{if(active){setProjects(all.filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));setProjectsError(false);}}).catch(()=>{if(active)setProjectsError(true);}).finally(()=>{if(active)setProjectsSeen(true);});return()=>{active=false;};},[studio]));
 const [picked,setPicked]=useState<{video:HomeVideo}|{reference:ReturnType<typeof homeModel>['sources'][number]}|null>(null);
 // The App Store build has no social accounts, so there the days are the days you filmed, and it says so.
 const verb=socialAvailable?'posted':'filmed';
 const videos=useMemo(()=>socialAvailable?(posts||evidence.records?postedVideos(evidence.records,posts,projects):null):filmedVideos(projects),[posts,evidence.records,projects]);
 const now=new Date(),offset=now.getTimezoneOffset();
 let model:ReturnType<typeof homeModel<HomeVideo>>|null=null,profileError:string|null=null;
 try{if(data)model=homeModel(data,videos,now,offset);}catch(e){profileError=e instanceof Error?e.message:'Your profile didn’t load.';}
 async function action(id:string,state:'saved'|'dismissed'|null){
  if(lock.current)return;lock.current=true;setBusy(true);setActionError(null);
  try{const product=productApi(client!,owner),row=await product.read();await product.sourceAction(id,state,row?.updated_at??null);await refresh();if(alive.current)setPicked(null);}catch(e){if(alive.current)setActionError(e instanceof Error?e.message:'That didn’t save. Try again.');}finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function view(url:string){try{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});}catch{if(alive.current)setActionError('That video didn’t open. Try again.');}}
 // The first load failed. It stays that way while it is being tried again.
 const [failed,setFailed]=useState(false);
 useEffect(()=>{if(!data){if(error)setFailed(true);return;}if(!failed)return;setFailed(false);if(socialAvailable){void loadMetrics();void evidence.refresh();}},[data,error]);
 const settled=!!data&&!!model?.profile.completedAt&&projectsSeen||!data&&!!error||!!profileError;
 useEffect(()=>{if(settled)arrive();},[settled]);
 // Only from real counts, and only once both places they come from have answered.
 useEffect(()=>{if(settled&&socialAvailable&&posts&&!evidence.loading)void offerWin(owner,bigWins(videos));},[settled,posts,evidence.loading,videos,owner]);
 if(!loading&&data&&model&&!model.profile.completedAt)return <Redirect href="/onboarding"/>;
 const target=model?.target??null,seen=model?.observedThisWeek??null,weekStart=model?.weekStart;
 const reload=()=>{void refresh();if(socialAvailable){void loadMetrics();void evidence.refresh();}};
 return <Screen onRefresh={reload} refreshing={loading&&!!data} bar contentStyle={{gap:28}} header={<Emerge style={{paddingHorizontal:22,paddingTop:10,paddingBottom:8}}><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={[styles.h1,{fontSize:34,lineHeight:42}]}>hey, <Text style={[styles.h1,{fontSize:34,lineHeight:42}]}>{model?.name??'you'}</Text></Text></Emerge>}>
  <GoalReward owner={owner} week={weekStart} reached={!!target&&seen!==null&&seen>=target}/>
  {!data&&(error||failed)?<Offline busy={loading} retry={reload}/>:<FlowError message={error||profileError||(picked?null:actionError)}/>}
  {data&&model&&<>
   <Emerge><StreakGrid owner={owner} verb={verb} marks={videos&&postingWeek(videos.map(v=>v.posted_at),now,offset)} count={seen} target={target} weeks={model.streakWeeks} videos={(videos??[]).filter(v=>v.posted_at).slice(0,8)} open={video=>setPicked({video})}
    note={videos===null?(metricsLoading||evidence.loading?'Counting this week’s posts…':'Posting progress is unavailable.'):!socialAvailable?'Counts the days you filmed on this iPhone.':model.capped?'From your latest 200 posts, so your streak is unavailable.':null}/></Emerge>
   {socialAvailable&&videos?.length===0&&<NavigationRow label="Connect TikTok or Instagram" detail="So your posts light up the streak" icon="person.crop.circle.badge.checkmark" onPress={()=>router.push('/connections')}/>}
   {socialAvailable&&<FlowError message={metricsError||evidence.error}/>}
   <Emerge><PasteBox/></Emerge>
   <Suggested data={data} projects={projects} sources={model.sources} pending={model.pending} open={reference=>setPicked({reference})}/>
   {projectsError&&<Text style={styles.dim}>Your projects didn’t load. Open your projects to try again.</Text>}
  </>}
  {picked&&'video' in picked&&<Sheet own={!!picked.video.title} title={picked.video.title||'Your video'} close={()=>setPicked(null)}>
   <FlowError message={actionError}/>
   <View style={{gap:2}}>
    {picked.video.views!==null&&<Text style={[styles.h1,{fontVariant:['tabular-nums']}]}>{picked.video.views.toLocaleString()} views</Text>}
    <Text style={styles.dim}>{[picked.video.likes===null?null:`${picked.video.likes.toLocaleString()} likes`,picked.video.comments===null?null:`${picked.video.comments.toLocaleString()} comments`,picked.video.posted_at?`${verb} ${new Date(picked.video.posted_at).toLocaleDateString()}`:null,picked.video.platform].filter(Boolean).join(' · ')}</Text>
    {picked.video.asOf&&<Text style={styles.dim}>Numbers from {new Date(picked.video.asOf).toLocaleDateString()}</Text>}
   </View>
   {picked.video.url&&<><FlowButton label="Make one like it" onPress={()=>{const url=picked.video.url!;setPicked(null);router.push({pathname:'/create',params:{url}});}}/><FlowButton secondary label="Watch" onPress={()=>{const url=picked.video.url!;setPicked(null);setTimeout(()=>void view(url),400);}}/></>}
   {picked.video.project&&<FlowButton label="Open it" onPress={()=>{const project=picked.video.project!;setPicked(null);router.push({pathname:'/studio/[project]',params:{project}});}}/>}
  </Sheet>}
  {picked&&'reference' in picked&&<Sheet own title={picked.reference.title} close={()=>{if(!busy)setPicked(null);}}>
   <FlowError message={actionError}/>
   <FlowButton label="Write my version" disabled={busy} onPress={()=>{const url=picked.reference.url;setPicked(null);router.push({pathname:'/create',params:{url}});}}/>
   <FlowButton secondary label="Watch" disabled={busy} onPress={()=>{const url=picked.reference.url;setPicked(null);setTimeout(()=>void view(url),400);}}/>
   <FlowButton quiet label="Don’t suggest this" busy={busy} onPress={()=>void action(picked.reference.id,'dismissed')}/>
  </Sheet>}
 </Screen>;
}
/** Hitting the weekly goal is felt once per week, the first time home shows it. */
function GoalReward({owner,week,reached}:{owner:string;week:string|undefined;reached:boolean}){
 useEffect(()=>{
  if(!reached||!week)return;let active=true;const key=`lynxr.goal.felt.${owner}`,day=week.slice(0,10);
  void AsyncStorage.getItem(key).then(v=>{if(!active||v===day)return;haptic('reward');return AsyncStorage.setItem(key,day);}).catch(()=>{});
  return()=>{active=false;};
 },[owner,week,reached]);
 return null;
}
