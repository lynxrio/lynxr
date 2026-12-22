import {useMemo,useState} from 'react';
import {View} from 'react-native';
import {useRouter} from 'expo-router';
import type {CreatorData} from '../contracts';
import type {AccountEvidence} from '../../../shared/social-evidence';
import {sourceState} from '../../../shared/creator-sources';
import {readProfile} from '../../../shared/creator-profile';
import {showcase,videoIdentity,type ShowcaseObservation} from '../../../shared/creator-showcase';
import {FlowButton,FlowText,flowStyles} from './ui';
export function CreatorShowcase({owner,data,records,view,action,busy}:{owner:string;data:CreatorData;records:AccountEvidence[]|null;view:(url:string)=>void;action:(id:string,state:'saved'|'dismissed'|null)=>void;busy:boolean}){
 const router=useRouter(),[expanded,setExpanded]=useState<string|null>(null);
 const profile=readProfile(data),niche=profile.niches[0];
 const videos=useMemo(()=>{
  const observations:ShowcaseObservation[]=(records??[]).flatMap(a=>a.snapshot.videos.flatMap(v=>v.url?[{ownerId:owner,ownership:'authorized_provider' as const,provider:a.snapshot.provider,platform:a.platform,url:v.url,title:v.caption||'Your TikTok video',observedAt:a.snapshot.observedAt,publishedAt:v.publishedAt,views:v.views,likes:v.likes,comments:v.comments,shares:v.shares}]:[]));
  const references=(data.library??[]).flatMap(item=>{
   if(!item||typeof item.url!=='string'||!videoIdentity(item.url)||sourceState(data,item.id)==='dismissed')return [];
   const job=data.adaptations?.find(j=>j.libraryId===item.id&&j.status==='done');
   // Only actual labelled brand context can establish a niche match.
   const brand=job?.brandId?(Array.isArray(data.brands)?data.brands:[]).find((b:{id:string})=>b?.id===job.brandId):null;
   return [{ownerId:owner,url:item.url,title:item.title||job?.source?.title||'Saved reference',niches:typeof brand?.niche==='string'?[brand.niche]:[],scriptId:job?.id??null,sourceId:item.id}];
  });
  return showcase({ownerId:owner,observations,references,niches:profile.niches});
 },[owner,data,records]);
 return <>
  <FlowText>Your video showcase · {videos.length}/8</FlowText>
  <FlowText quiet>Verified Lynxr publications first, then your connected account videos, then niche references. Saved references fill remaining spaces. Missing metrics stay unavailable.</FlowText>
  {!videos.length&&<View style={flowStyles.card}><FlowText>Your next reference starts here.</FlowText><FlowText quiet>Add a real video link to analyze its structure and build your own script.</FlowText><FlowButton label="Import inspiration" onPress={()=>router.push('/create')}/></View>}
  {videos.map(v=>{
   const job=data.adaptations?.find(j=>j.status==='done'&&data.library?.some(l=>l.id===j.libraryId&&videoIdentity(l.url)===v.key));
   const source=job?.source;
   return <View key={v.key} style={flowStyles.card}>
    <FlowText quiet>{v.kind==='lynxr'?'Your Lynxr publication':v.kind==='personal'?'Your connected account':v.kind==='niche_reference'?'Niche recommendation':'Saved reference · recommendation'}</FlowText>
    <FlowText>{v.title}</FlowText>
    {v.kind==='personal'||v.kind==='lynxr'?<><FlowText quiet>{v.views===null?'Views unavailable':`${v.views.toLocaleString()} views`} · {v.likes===null?'Likes unavailable':`${v.likes.toLocaleString()} likes`}</FlowText>{'observedAt' in v&&<FlowText quiet>Observed {new Date(v.observedAt).toLocaleDateString()} · account sample, not a causal result.</FlowText>}</>:<FlowText quiet>Personal performance metrics unavailable for this reference.</FlowText>}
    <View style={flowStyles.row}><FlowButton secondary label="Watch video" onPress={()=>view(v.url)}/><FlowButton secondary label={expanded===v.key?'Hide format':'Understand format'} onPress={()=>setExpanded(expanded===v.key?null:v.key)}/></View>
    {'sourceId' in v&&v.sourceId&&<View style={flowStyles.row}><FlowButton secondary label={sourceState(data,v.sourceId)==='saved'?'Unsave reference':'Save reference'} disabled={busy} onPress={()=>action(v.sourceId!,sourceState(data,v.sourceId!)==='saved'?null:'saved')}/><FlowButton secondary label="Dismiss reference" disabled={busy} onPress={()=>action(v.sourceId!,'dismissed')}/></View>}
    {expanded===v.key&&<View style={{gap:10}}>
     {source?<><FlowText>{source.title||'Analyzed source structure'}</FlowText><FlowText quiet>{source.duration?`${source.duration}s source · `:''}{source.shots?.length??0} analyzed shots</FlowText>{source.script?.segments?.slice(0,4).map((s,i)=><FlowText key={i}>{s[0]}–{s[1]}s · {s[2]}</FlowText>)}{source.shots?.slice(0,3).map((s,i)=><FlowText quiet key={i}>{s.visual||s.onscreen_text}</FlowText>)}<FlowButton secondary label="Open full source analysis" onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:job!.id}})}/></>:<FlowText quiet>Analyze this video to inspect its actual hook, beats and shot structure. Performance alone does not explain why it worked.</FlowText>}
     <FlowButton label={source?'Generate my personalized script':'Analyze and create my script'} onPress={()=>router.push({pathname:'/create',params:{url:v.url}})}/>
    </View>}
   </View>;
  })}
  <View style={flowStyles.card}><FlowText>Hook starters{niche?` · ${niche}`:''}</FlowText><FlowText quiet>Writing prompts to personalize, not measured performance claims.</FlowText><FlowText>“The {niche||'creative'} mistake I wish I’d caught sooner…”</FlowText><FlowText>“Here’s what changed when I tried one different approach…”</FlowText><FlowButton secondary label="Build a script from inspiration" onPress={()=>router.push('/create')}/></View>
 </>;
}
