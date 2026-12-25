import {useEffect,useState,type ReactNode} from 'react';
import {Pressable,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useRouter} from 'expo-router';
import type {SymbolViewProps} from 'expo-symbols';
import type {HomeVideo} from '../home-model';
import {levelNames} from '../level-names';
import {bestOf,creatorPath,short,type Best,type Step} from '../levels';
import {practiceScript} from '../onboarding/practice';
import type {Project} from '../studio/model';
import {desktop} from '../theme';
import {Icon,Text,color,styles} from '../ui';
import {openCreative} from './creative';
// Read like a list of messages (owner, 2026-12-24): one column of circles, all one size, words lined up beside them.
const size=52,edge=4,gap=14;
type Paint={fill:string;edge:string;ink:string};
const done:Paint={fill:'#f4d23c',edge:'#cfa916',ink:desktop.camera},now:Paint={fill:'#ff7a5c',edge:'#d24a2c',ink:desktop.camera},later:Paint={fill:'#e9e6df',edge:'#cfcac1',ink:'#8b867e'};
const places:Record<string,{icon:SymbolViewProps['name'];paint?:Paint}>={
 account:{icon:'checkmark'},filmed:{icon:'video.fill'},posted:{icon:'paperplane.fill'},'1k':{icon:'eye.fill'},weeks:{icon:'flame.fill'},
 mogger:{icon:'bolt.fill',paint:{fill:'#cfe6ff',edge:'#9fc3e6',ink:desktop.camera}},
 micro:{icon:'star.fill',paint:{fill:'#a5d2ff',edge:'#6fa9e0',ink:desktop.camera}},
 influencer:{icon:'trophy.fill',paint:now},
 mega:{icon:'sparkles',paint:{fill:'#2d2b28',edge:'#0f0e0d',ink:'#f4d23c'}},
 streamer:{icon:'flame.fill',paint:{fill:'#2d2b28',edge:'#0f0e0d',ink:'#ff7a5c'}},
 boss:{icon:'crown.fill',paint:done},
};
/** What is under the title when there is nothing of their own to say. */
const under:Record<string,string>={filmed:'any length counts',posted:'on tiktok or instagram','1k':'on one video',weeks:'hit your goal every week'};
const day=(iso:string|null|undefined)=>{const d=iso?new Date(iso):null;return d&&Number.isFinite(d.getTime())?d.toLocaleDateString('en-US',{month:'short',day:'numeric',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):null;};
function Circle({paint,icon}:{paint:Paint;icon:ReactNode}){
 const round={position:'absolute',width:size,height:size,borderRadius:size/2} as const;
 return <View style={{width:size,height:size+edge}}>
  <View style={[round,{top:edge,backgroundColor:paint.edge}]}/>
  <View style={[round,{top:0,alignItems:'center',justifyContent:'center',backgroundColor:paint.fill,backgroundImage:'linear-gradient(180deg, rgba(255,253,251,.34) 0%, rgba(255,253,251,0) 55%)'} as never]}>{icon}</View>
 </View>;
}
/** What level of creator they are, and the way up from here. */
export function CreatorPath({owner,since,videos,projects,weeks,linked}:{owner:string;/** When the account was made. */since?:string|null;videos:HomeVideo[]|null;projects:Project[];weeks:number|null;linked:boolean|null}){
 const router=useRouter(),[kept,setKept]=useState<Best|null>(null),key=`lynxr.home.best.${owner}`;
 useEffect(()=>{let active=true;void AsyncStorage.getItem(key).then(raw=>{const v=raw?JSON.parse(raw) as Partial<Best>:{};if(active)setKept({views:Number(v.views)||0,weeks:Number(v.weeks)||0});}).catch(()=>{if(active)setKept({views:0,weeks:0});});return()=>{active=false;};},[key]);
 const best=bestOf(videos,weeks,kept??{views:0,weeks:0});
 useEffect(()=>{if(kept&&(best.views>kept.views||best.weeks>kept.weeks)){setKept(best);void AsyncStorage.setItem(key,JSON.stringify(best)).catch(()=>{});}},[kept,best.views,best.weeks,key]);
 const path=creatorPath({videos,projects,best,linked,names:levelNames});
 // Only dates that are really known: the day the account was made, and the first thing filmed on this iPhone.
 const first=projects.filter(p=>p.script.id!==practiceScript.id).flatMap(p=>p.takes.filter(t=>t.state==='ready'&&t.kind!=='imported').map(t=>t.createdAt)).sort()[0];
 const dates:Record<string,string|null>={account:day(since),filmed:day(first)};
 // Nothing to show until what they reached before is known: a level that jumps up on its own looks like a mistake.
 if(!kept)return null;
 const look=(s:Step)=>s.done?done:s.now?places[s.id]!.paint??now:later;
 return <View style={{gap:14}}>
  <View style={{gap:4}}><Text own accessibilityRole="header" style={[styles.h1,{fontSize:28,lineHeight:34}]}>{path.level}</Text>{path.next&&<Text own style={styles.dim}>{`next up: ${path.next.name}, at ${short(path.next.views)} views on one video`}</Text>}</View>
  <View>{path.steps.map((s,i)=>{
   const paint=look(s),detail=s.detail??(s.done&&s.id==='filmed'?'the first of many':under[s.id]),date=s.done?dates[s.id]:null,said=[s.title,detail].filter(Boolean).join(', '),dim=!s.done&&!s.now;
   const row=(pressed:boolean)=><View style={{flexDirection:'row',alignItems:'center',gap,opacity:pressed?0.55:1}}>
    {s.now&&<View style={{position:'absolute',left:-15,width:9,height:9,borderRadius:4.5,backgroundColor:now.edge}}/>}
    <Circle paint={paint} icon={<Icon name={s.done?'checkmark':places[s.id]!.icon} fallback="•" size={22} tint={paint.ink}/>}/>
    <View style={{flex:1,minHeight:80,paddingVertical:12,flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:i<path.steps.length-1?1:0,borderBottomColor:color.edge}}>
     <View style={{flex:1,gap:2}}>
      <Text own style={{fontSize:18,lineHeight:23,fontWeight:'700',letterSpacing:-0.4,color:dim?color.dim:color.ink}}>{s.title}</Text>
      {!!detail&&<Text own numberOfLines={2} style={styles.dim}>{detail}</Text>}
     </View>
     {!!date&&<Text style={[styles.dim,{alignSelf:'flex-start',marginTop:7}]}>{date}</Text>}
     {!!s.todo&&<Icon name="chevron.right" fallback="›" size={13} tint={color.dim}/>}
    </View>
   </View>;
   return s.todo?<Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${said}. Up next`} accessibilityHint={s.todo==='link'?'Links your tiktok or instagram':'Opens creative mode'} onPress={()=>s.todo==='link'?router.push('/connections'):openCreative()}>{({pressed})=>row(pressed)}</Pressable>
    :<View key={s.id} accessible accessibilityLabel={`${said}. ${s.done?`Done${date?`, ${date}`:''}`:'Not yet'}`}>{row(false)}</View>;
  })}</View>
 </View>;
}
