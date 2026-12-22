import {useCallback,useMemo,useState} from 'react';import {View} from 'react-native';import {useFocusEffect,useRouter} from 'expo-router';
import {studioService} from '../studio/service';import type {Project} from '../studio/model';import {FlowButton,FlowText,flowStyles} from './ui';
export function ResumeWork({owner}:{owner:string}){
 const router=useRouter(),api=useMemo(()=>studioService(owner),[owner]),[state,setState]=useState<{owner:string;projects:Project[];error:boolean}|null>(null);
 useFocusEffect(useCallback(()=>{let active=true;void api.list().then(projects=>{if(active)setState({owner,projects:projects.filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,3),error:false});}).catch(()=>{if(active)setState({owner,projects:[],error:true});});return()=>{active=false;};},[api,owner]));
 if(state?.owner!==owner)return null;
 return <>{state.projects.length>0&&<FlowText>Pick up where you left off</FlowText>}{state.projects.map(p=><View key={p.id} style={flowStyles.card}><FlowText>{p.script.title}</FlowText><FlowText quiet>{p.workflow?.stage||'film'} · {p.takes.filter(t=>t.state==='ready').length} playable takes · {p.exports.filter(e=>e.status==='done').length} exports</FlowText><FlowButton label="Resume video" onPress={()=>router.push({pathname:'/studio/[project]',params:{project:p.id}})}/></View>)}{state.error&&<FlowText quiet>Local projects could not be loaded. Open Studio projects to retry or recover them.</FlowText>}</>;
}
