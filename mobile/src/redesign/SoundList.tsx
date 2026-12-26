import {useEffect,useMemo,useState} from 'react';
import {Pressable,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useVideoPlayer} from 'expo-video';
import {scriptDisplay} from '../script-display';
import {studioService} from '../studio/service';
import {Group,Icon,Text,color,styles} from '../ui';
import {takeOff} from '../studio/shelf';
import {alone} from './alone';
import {sure} from './ClipGrid';
import type {Heard} from './folder-choice';
import {useFront} from './front';
/** A pop is shorter than a second, and still not nothing. */
const clock=(length:number)=>{const s=Math.max(1,Math.round(length));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
/** Heard once through, and it stops when they leave. */
function Playing({uri,over,failed}:{uri:string;over:()=>void;failed:()=>void}){
 const player=useVideoPlayer({uri},p=>{p.loop=false;p.play();}),front=useFront();
 useEffect(()=>{const end=player.addListener('playToEnd',over),bad=player.addListener('statusChange',e=>{if(e.status==='error')failed();});return()=>{end.remove();bad.remove();};},[player]);
 useEffect(()=>{if(!front)over();},[front]);
 useEffect(()=>alone(over),[]);
 return null;
}
/** The sounds and voices in their videos. The button plays one, the row opens the video it is in. One that isn't in a video yet is only played, and can be deleted. */
export function SoundList({owner,all}:{owner:string;all:Heard[]}){
 const router=useRouter(),api=useMemo(()=>studioService(owner),[owner]),[on,setOn]=useState<{key:string;uri:string|null}|null>(null),[bad,setBad]=useState<{key:string;said:string}|null>(null);
 const failed=(key:string)=>{setOn(null);setBad({key,said:'this one didn’t play. it’s still here.'});};
 const remove=(s:Heard)=>sure(`Delete ${s.name}?`,()=>{setOn(null);void takeOff(owner,api,s.id).catch(()=>setBad({key:s.key,said:'that didn’t delete. try again.'}));});
 const play=(s:Heard)=>{setBad(null);if(on?.key===s.key){setOn(null);return;}setOn({key:s.key,uri:null});void api.uri(s.project.id,s.file).then(uri=>setOn(o=>o?.key===s.key?{...o,uri}:o)).catch(()=>failed(s.key));};
 return <><Group>{all.map(s=>{const title=scriptDisplay(s.project.script.snapshot,s.project.script.title).title,playing=on?.key===s.key;
  return <View key={s.key} style={{flexDirection:'row',alignItems:'center',gap:12,borderBottomWidth:1,borderBottomColor:color.edge}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${playing?'Stop':'Play'} ${s.name}`} onPress={()=>play(s)} style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:color.softInk,opacity:pressed?0.55:1})}><Icon name={playing?'pause.fill':'play.fill'} fallback={playing?'❚❚':'▶'} size={16}/></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={`${s.name}, ${clock(s.duration)}${s.shelf?'':`, in ${title}`}`} accessibilityHint={s.shelf?'Plays it':'Opens the video'} onPress={()=>s.shelf?play(s):router.push({pathname:'/studio/[project]',params:{project:s.project.id}})} style={({pressed})=>({flex:1,minHeight:68,justifyContent:'center',gap:3,paddingVertical:13,opacity:pressed?0.55:1})}>
    <Text own numberOfLines={1} style={[styles.body,{fontWeight:'500'}]}>{s.name}</Text><Text own numberOfLines={1} style={[styles.mono,bad?.key===s.key&&{color:color.bad}]}>{bad?.key===s.key?bad.said:`${clock(s.duration)}${s.shelf?'':` · ${title}`}`}</Text>
   </Pressable>
   {s.shelf&&<Pressable accessibilityRole="button" accessibilityLabel={`Delete ${s.name}`} onPress={()=>remove(s)} style={({pressed})=>({width:44,height:44,marginRight:-10,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name="trash" fallback="×" size={17} tint={color.text2}/></Pressable>}
  </View>;})}</Group>
  {on?.uri&&<Playing key={on.key} uri={on.uri} over={()=>setOn(null)} failed={()=>failed(on.key)}/>}
 </>;
}
