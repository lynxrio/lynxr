import {useState,type ReactNode} from 'react';
import {Pressable,useWindowDimensions,View} from 'react-native';
import {Button,Icon,Moment,Text,color,styles} from '../ui';
import {LocalPreview} from './Preview';
import type {Export,Project,Shot,Take} from './model';
import {selected} from './model';
import type {RollLine} from './roll';

/** What a person reads for a shot: its words, or what happens in it. */
export const shotText=(shot:Shot)=>shot.spoken?.trim()||shot.visual?.trim()||'';
/** Playable tries for a shot, best first. The raw recording behind them stays out of the list. */
export function shotTakes(project:Project,shot:Shot,line?:RollLine):Take[]{
 const usable=(t:Take)=>t.shotId===shot.id&&t.state==='ready'&&(!!t.attempt||!t.rollWords);
 const best=(line?.attempts??[]).filter(usable);
 return [...best,...project.takes.filter(t=>usable(t)&&!best.some(b=>b.id===t.id)).reverse()];
}
/** "line 4 needs one more" / "lines 2 and 4 need one more". */
export function missingTitle(numbers:number[]){
 if(numbers.length===1)return `Line ${numbers[0]} needs one more`;
 if(numbers.length>4)return `${numbers.length} lines need one more`;
 return `Lines ${numbers.slice(0,-1).join(', ')} and ${numbers.at(-1)} need one more`;
}
const seconds=(t:Take)=>t.attempt?t.attempt.end-t.attempt.start:t.duration??0;

/** Each line with its takes one tap away. */
export function LineList({owner,project,lines,open,onOpen,busy,pick}:{owner:string;project:Project;lines:RollLine[];open:string|null;onOpen:(id:string|null)=>void;busy:boolean;pick:(shotId:string,takeId:string)=>void}){
 return <View>{project.shots.map((shot,i)=>{
  const line=lines.find(l=>l.shot.id===shot.id),takes=shotTakes(project,shot,line),chosen=selected(project,shot),expanded=open===shot.id,text=shotText(shot);
  const count=!chosen?'Needs one more':`${takes.length} take${takes.length===1?'':'s'}`;
  return <View key={shot.id} style={{borderBottomWidth:1,borderBottomColor:color.edge}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${line?`Line ${line.number}`:`Shot ${i+1}`}: ${text||shot.label}. ${count}`} accessibilityState={{expanded}} disabled={!takes.length} onPress={()=>onOpen(expanded?null:shot.id)}
    style={({pressed})=>({minHeight:60,paddingVertical:14,flexDirection:'row',alignItems:'center',gap:14,opacity:pressed?0.55:1})}>
    <Text style={[styles.mono,{minWidth:20}]}>{line?.number??'·'}</Text>
    <View style={{flex:1,gap:3}}><Text own={!!text} numberOfLines={expanded?undefined:2} style={styles.body}>{text||'No words'}</Text>
     <Text style={[styles.dim,!chosen&&{color:color.bad,fontWeight:'600'}]}>{count}</Text></View>
    {!!takes.length&&<Icon name={expanded?'chevron.up':'chevron.down'} fallback="⌄" size={13} tint={color.dim}/>}
   </Pressable>
   {expanded&&<Takes key={shot.id} owner={owner} project={project} shot={shot} takes={takes} busy={busy} pick={pick}/>}
  </View>;})}
 </View>;
}
function Takes({owner,project,shot,takes,busy,pick}:{owner:string;project:Project;shot:Shot;takes:Take[];busy:boolean;pick:(shotId:string,takeId:string)=>void}){
 const [playing,setPlaying]=useState<string|null>(null),{height}=useWindowDimensions();
 const take=takes.find(t=>t.id===playing);
 return <View style={{gap:14,paddingBottom:20}}>
  {take&&<LocalPreview key={take.id} portrait owner={owner} project={project.id} file={take.file} start={take.attempt?.start??0} end={take.attempt?.end??take.duration??undefined} height={Math.min(340,height*0.4)}/>}
  {takes.map((t,i)=>{const using=t.id===shot.selectedTakeId;return <View key={t.id} style={{flexDirection:'row',alignItems:'center',gap:10,minHeight:48}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`Play take ${i+1}`} accessibilityState={{selected:playing===t.id}} onPress={()=>setPlaying(playing===t.id?null:t.id)} style={({pressed})=>({width:46,height:46,borderRadius:23,alignItems:'center',justifyContent:'center',backgroundColor:color.softInk,opacity:pressed?0.6:1})}>
    <Icon name={playing===t.id?'xmark':'play.fill'} fallback="▷" size={16}/></Pressable>
   <View style={{flex:1}}><Text style={[styles.body,{fontWeight:'600'}]}>Take {i+1}</Text>
    <Text style={[styles.dim,{fontVariant:['tabular-nums']}]}>{seconds(t).toFixed(1)}s{t.attempt&&!t.attempt.complete?' · didn’t finish the line':''}</Text></View>
   {using?<View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:8}}><Icon name="checkmark" fallback="✓" size={13}/><Text style={[styles.dim,{color:color.ink,fontWeight:'600'}]}>In your video</Text></View>
    :<Button secondary compact label="Use this one" accessibilityLabel={`Use take ${i+1}`} disabled={busy} onPress={()=>pick(shot.id,t.id)}/>}
  </View>;})}
 </View>;
}
/** The finished video comes first; everything else sits under it. */
export function FinishedVideo({owner,project,video,children}:{owner:string;project:Project;video:Export;children?:ReactNode}){
 const {height,width}=useWindowDimensions(),size=Math.min(height*0.56,(width-44)*16/9);
 return <View style={{gap:14}}>
  <LocalPreview key={video.id} portrait owner={owner} project={project.id} file={video.file} height={size}/>
  {children}
 </View>;
}
/** Finding takes, or joining them. Nothing here reports a result that hasn't happened. */
export function Working({title,detail,cancel}:{title:string;detail:string;cancel?:()=>void}){
 return <View style={{flexGrow:1,justifyContent:'center',paddingBottom:60}}><Moment title={title} detail={detail} size={132}>{cancel&&<Button quiet label="Cancel" onPress={cancel}/>}</Moment></View>;
}
