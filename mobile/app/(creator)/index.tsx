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
import {peek,type Folder} from '../../src/redesign/Folders';
import {HomeFolders} from '../../src/redesign/HomeFolders';
import {brandIn,brandPick,choose,howMany,inside,isKind,kindName,picksNow,type Choice} from '../../src/redesign/folder-choice';
import {setHeld,setPicks,usePicks} from '../../src/redesign/folder-picks';
import {useFiling} from '../../src/redesign/filing';
import {slideTo} from '../../src/redesign/pages';
import {blank} from '../../src/redesign/waiting';
import {workspace} from '../../src/workspace';
import {entries,scriptTitle} from '../../src/contracts';
import {brandDisplay,scriptDisplay} from '../../src/script-display';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View,useWindowDimensions} from 'react-native';
import {Redirect,useRouter} from 'expo-router';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {socialApi,type ObservedPost} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {gotWanted} from '../../src/auth-link';
import {offerMoments} from '../../src/redesign/moments';
import {filmedVideos,homeModel,moments,nextUp,postedVideos,type HomeVideo} from '../../src/home-model';
import {studioService} from '../../src/studio/service';
import type {Project} from '../../src/studio/model';
import {useShelf} from '../../src/studio/shelf';
import {useSaved} from '../../src/redesign/use-saved';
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
 // It is taking a while. The page comes out anyway, as filming doesn't need any of it.
 const [slow,setSlow]=useState(false);
 useEffect(()=>{if(data)return;const t=setTimeout(()=>setSlow(true),4000);return()=>clearTimeout(t);},[!data]);
 const settled=!!data&&!!model?.profile.completedAt&&projectsSeen||!data&&(!!error||failed||slow)||!!profileError;
 useEffect(()=>{if(settled)arrive();},[settled]);
 // A script they opened from the website while they were signed out.
 const ready=settled&&!!model?.profile.completedAt;
 useEffect(()=>{const to=ready&&gotWanted();if(to)router.push(to as '/');},[ready]);
 // Only from what really happened, and only once every place it comes from has answered.
 const counted=settled&&!!model&&projectsSeen&&!projectsError&&(!socialAvailable||posts!==null&&!evidence.loading);
 useEffect(()=>{if(counted&&model)void offerMoments(owner,moments({videos,projects}));},[counted,videos,projects,owner]);
 // Nothing to pull on here, so it catches up by itself when they come back to it.
 const fresh=useRef(Date.now());
 const reload=()=>{fresh.current=Date.now();void refresh();if(socialAvailable){void loadMetrics();void evidence.refresh();}},again=useRef(reload);again.current=reload;
 useShown(useCallback(()=>{if(Date.now()-fresh.current>60000)again.current();},[]));
 // Newest first, the ones still being written too, so the number is what they find inside.
 const scripts=useMemo(()=>data?workspace(data,'all',null).groups.flatMap(g=>g.jobs):null,[data]);
 const filmed=useMemo(()=>projects.filter(p=>!blank(p)),[projects]);
 // The three folders are whatever they picked. Library lists exactly what is counted here.
 const router=useRouter(),filing=useFiling(owner),shelf=useShelf(owner),{refs}=useSaved(owner),choices=usePicks(owner),picked=choices?.picks??null;
 const brands=useMemo(()=>workspace(data,'brand',null).brands.map(b=>({id:b.id,name:brandDisplay(b)})),[data]),known=useMemo(()=>new Set(brands.map(b=>b.id)),[brands]);
 const picks=useMemo(()=>picksNow(picked,known),[picked,known]);
 const folder=(c:Choice):Folder=>{
  const id=brandIn(c),brand=brands.find(b=>b.id===id),got=scripts&&filing&&projectsSeen&&!projectsError?inside(c,{refs,projects,shelf:shelf??null,jobs:scripts,entries:entries(data),filing,known}):null;
  return {label:isKind(c)?kindName[c]:brand?.name??'general',own:!!brand,count:got&&howMany(got),holds:got?peek(got):[],open:()=>isKind(c)?router.push({pathname:'/folder',params:{kind:c}}):slideTo('library',c)};
 };
 // A brand made from here goes into the folder it was made for.
 const making=useRef<{known:ReadonlySet<string>;at:number}|null>(null);
 // Back without one: a brand made some other day has nothing to do with that folder.
 useShown(useCallback(()=>{const t=setTimeout(()=>{making.current=null;},1500);return()=>clearTimeout(t);},[]));
 useEffect(()=>{const m=making.current,fresh=m&&brands.find(b=>!m.known.has(b.id));if(!m||!fresh)return;making.current=null;setPicks(owner,choose(picks,m.at,brandPick(fresh.id)));},[brands]);
 const next=useMemo(()=>nextUp(filmed,scripts??[]),[filmed,scripts]);
 const title=next.kind==='script'?scriptDisplay(next.job,scriptTitle(next.job,data)).title:'';
 if(!loading&&data&&model&&!model.profile.completedAt)return <Redirect href="/onboarding"/>;
 return <View style={{flex:1}}>
  {settled&&<JustHim name={data&&model?model.name??'you':null}>
   {!data?<Emerge>{error||failed?<Offline busy={loading} retry={reload}/>:<View accessibilityLiveRegion="polite" style={{gap:6,paddingTop:24}}><Text accessibilityRole="header" style={styles.h1}>still loading</Text><Text style={styles.body}>Your internet is slow right now. You can film while you wait.</Text></View>}</Emerge>:<>
    <FlowError message={error||profileError}/>
    {projectsError?<Text style={styles.dim}>Your videos didn’t load. Your recordings are safe. Come back to this page to try again.</Text>:<Emerge><NextCard owner={owner} next={next} title={title}/></Emerge>}
    <Emerge style={{marginTop:height<700?10:22}}><HomeFolders owner={owner} width={width-36} now={picks} look={folder} brands={brands} pick={next=>setPicks(owner,next)} held={()=>setHeld(owner)} add={at=>{making.current={known,at};router.push({pathname:'/brands',params:{edit:'new'}});}}/>
     {choices?.seen===false&&height>=700&&<Text style={[styles.dim,{textAlign:'center',marginTop:12}]}>hold a folder to change it</Text>}</Emerge>
   </>}
  </JustHim>}
 </View>;
}
