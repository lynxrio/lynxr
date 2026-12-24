import {Library} from './library';
import {Settings} from './settings';
import {Pager} from '../../src/redesign/Pager';
import {Film} from '../../src/redesign/Film';
import {Editor} from '../../src/redesign/Editor';
import {useShown} from '../../src/redesign/front';
import {Emerge,arrive} from '../../src/redesign/Arrive';
import {Offline} from '../../src/redesign/Offline';
import {JustHim} from '../../src/redesign/JustHim';
import {NextCard} from '../../src/redesign/NextCard';
import {Folders,type Cover} from '../../src/redesign/Folders';
import {slideTo} from '../../src/redesign/pages';
import {blank,postable} from '../../src/redesign/waiting';
import {workspace} from '../../src/workspace';
import {entries,scriptTitle} from '../../src/contracts';
import {scriptDisplay} from '../../src/script-display';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View,useWindowDimensions} from 'react-native';
import {Redirect} from 'expo-router';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {socialApi,type ObservedPost} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {offerMoments} from '../../src/redesign/moments';
import {filmedVideos,homeModel,moments,nextUp,postedVideos,type HomeVideo} from '../../src/home-model';
import {studioService} from '../../src/studio/service';
import type {Project} from '../../src/studio/model';
import {savedScripts,unfilmed} from '../../src/studio/own-script';
import {FlowError} from '../../src/redesign/ui';
import {Text,styles} from '../../src/ui';
const socialAvailable=process.env.EXPO_PUBLIC_APP_STORE_RELEASE!=='1';
/** Home, library, the camera, the editor and profile, side by side. */
export default function Pages(){return <Pager>{{home:<CreatorHome/>,library:<Library/>,teleprompter:<Film/>,editor:<Editor/>,profile:<Settings/>}}</Pager>;}
function CreatorHome(){
 const {user}=useSession()!,owner=user.id,{width,height}=useWindowDimensions(),{data,error,loading,refresh}=useLibrary();
 const api=useMemo(()=>socialApi(client!,owner,backendUrl,publishableKey),[owner]);
 const evidence=useConnectedEvidence(api);
 const alive=useRef(true);
 const [posts,setPosts]=useState<ObservedPost[]|null>(null);
 // Only for the moments he celebrates, so when it does not load there is simply nothing to celebrate.
 async function loadMetrics(){if(!socialAvailable)return;try{const rows=await api.posts();if(alive.current)setPosts(rows);}catch{}}
 useEffect(()=>{alive.current=true;void loadMetrics();return()=>{alive.current=false;};},[api]);
 const studio=useMemo(()=>studioService(owner),[owner]),[projects,setProjects]=useState<Project[]>([]),[projectsError,setProjectsError]=useState(false),[projectsSeen,setProjectsSeen]=useState(false);
 useShown(useCallback(()=>{let active=true;void studio.list().then(all=>{if(active){setProjects(all.filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));setProjectsError(false);}}).catch(()=>{if(active)setProjectsError(true);}).finally(()=>{if(active)setProjectsSeen(true);});return()=>{active=false;};},[studio]));
 const videos=useMemo(()=>socialAvailable?(posts||evidence.records?postedVideos(evidence.records,posts,projects):null):filmedVideos(projects),[posts,evidence.records,projects]);
 const now=new Date(),offset=now.getTimezoneOffset();
 let model:ReturnType<typeof homeModel<HomeVideo>>|null=null,profileError:string|null=null;
 try{if(data)model=homeModel(data,videos,now,offset);}catch(e){profileError=e instanceof Error?e.message:'Your profile didn’t load.';}
 // The first load failed. It stays that way while it is being tried again.
 const [failed,setFailed]=useState(false);
 useEffect(()=>{if(!data){if(error)setFailed(true);return;}if(!failed)return;setFailed(false);if(socialAvailable){void loadMetrics();void evidence.refresh();}},[data,error]);
 const settled=!!data&&!!model?.profile.completedAt&&projectsSeen||!data&&!!error||!!profileError;
 useEffect(()=>{if(settled)arrive();},[settled]);
 // Only from what really happened, and only once every place it comes from has answered.
 const counted=settled&&!!model&&projectsSeen&&!projectsError&&(!socialAvailable||posts!==null&&!evidence.loading);
 useEffect(()=>{if(counted&&model)void offerMoments(owner,moments({videos,projects,count:model.observedThisWeek,target:model.target,weeks:model.streakWeeks,weekStart:model.weekStart}));},[counted,videos,projects,model?.target,owner]);
 // Nothing to pull on here, so it catches up by itself when they come back to it.
 const fresh=useRef(Date.now());
 const reload=()=>{fresh.current=Date.now();void refresh();if(socialAvailable){void loadMetrics();void evidence.refresh();}},again=useRef(reload);again.current=reload;
 useShown(useCallback(()=>{if(Date.now()-fresh.current>60000)again.current();},[]));
 // Newest first, the ones still being written too, so the number is what they find inside.
 const scripts=useMemo(()=>data?workspace(data,'all',null).groups.flatMap(g=>g.jobs):null,[data]);
 const filmed=useMemo(()=>projects.filter(p=>!blank(p)),[projects]),footage=filmed.filter(p=>!unfilmed(p)),finished=projects.filter(postable);
 const kept=useMemo(()=>savedScripts(projects,entries(data)).length,[projects,data]);
 const covers=(from:Project[]):Cover[]=>from.slice(0,2).map(p=>{const take=p.takes.find(t=>t.state==='ready');return {project:p.id,file:take?.file??'',start:0};}).filter(c=>c.file);
 const next=useMemo(()=>nextUp(filmed,scripts??[]),[filmed,scripts]);
 const title=next.kind==='script'?scriptDisplay(next.job,scriptTitle(next.job,data)).title:'';
 if(!loading&&data&&model&&!model.profile.completedAt)return <Redirect href="/onboarding"/>;
 return <View style={{flex:1}}>
  {settled&&<JustHim name={data&&model?model.name??'you':null}>
   {!data?<Emerge><Offline busy={loading} retry={reload}/></Emerge>:<>
    <FlowError message={error||profileError}/>
    {projectsError?<Text style={styles.dim}>Your videos didn’t load. Your recordings are safe. Come back to this page to try again.</Text>:<Emerge><NextCard owner={owner} next={next} title={title}/></Emerge>}
    <Emerge style={{marginTop:height<700?10:22}}><Folders owner={owner} width={width-36} all={[
     {label:'scripts',count:scripts&&projectsSeen&&!projectsError?scripts.length+kept:null,holds:'pages',open:()=>slideTo('library','scripts')},
     {label:'footage',count:projectsError?null:footage.length,holds:covers(footage),open:()=>slideTo('library','projects')},
     {label:'finished',count:projectsError?null:finished.length,holds:covers(finished),open:()=>slideTo('library','finished')},
    ]}/></Emerge>
   </>}
  </JustHim>}
 </View>;
}
