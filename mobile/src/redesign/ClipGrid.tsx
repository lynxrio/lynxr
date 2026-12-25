import {useEffect,useMemo,useState} from 'react';
import {Alert,Image,Pressable,View,useWindowDimensions} from 'react-native';
import {useRouter} from 'expo-router';
import {scriptDisplay} from '../script-display';
import {LocalPreview} from '../studio/Preview';
import {studioService} from '../studio/service';
import {takeOff} from '../studio/shelf';
import {Button,ErrorText,Icon,Text,color,styles} from '../ui';
import {day} from '../theme';
import {Sheet} from './Sheet';
import type {Shown} from './folder-choice';
const clock=(s:number)=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
/** The first picture of a clip. A picture and not a player, as there can be a lot of them. */
export function Still({owner,project,file,length}:{owner:string;project:string;file:string;length:number}){
 const api=useMemo(()=>studioService(owner),[owner]),[uri,setURI]=useState<string|null>(null);
 useEffect(()=>{let on=true;void api.filmstrip(project,file,Math.max(1,Math.ceil(length)),360).then(all=>{if(on)setURI(all[0]?.uri??null);}).catch(()=>{});return()=>{on=false;};},[api,project,file,length]);
 return <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:color.softInk,alignItems:'center',justifyContent:'center'}}>{uri?<Image accessible={false} source={{uri}} resizeMode="cover" style={{position:'absolute',width:'100%',height:'100%'}}/>:<Icon name="video" fallback="▷" tint={color.dim}/>}</View>;
}
export function sure(title:string,then:()=>void){Alert.alert(title,'Videos that already use it won’t change.',[{text:'Keep it',style:'cancel'},{text:'Delete',style:'destructive',onPress:then}]);}
/** Their B-roll, like the photos on a phone. Pressing one plays it. */
export function ClipGrid({owner,all}:{owner:string;all:Shown[]}){
 const {width,height}=useWindowDimensions(),router=useRouter(),api=useMemo(()=>studioService(owner),[owner]),[open,setOpen]=useState<string|null>(null),[error,setError]=useState<string|null>(null),w=Math.floor((width-44-16)/3),now=all.find(c=>c.key===open);
 const title=(c:Shown)=>scriptDisplay(c.project.script.snapshot,c.project.script.title).title;
 return <><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{all.map((c,i)=><Pressable key={c.key} accessibilityRole="button" accessibilityLabel={`B-roll ${i+1}, ${clock(c.duration)}${c.shelf?'':`, in ${title(c)}`}`} onPress={()=>{setError(null);setOpen(c.key);}} style={({pressed})=>({width:w,height:w/0.7,borderRadius:14,overflow:'hidden',opacity:pressed?0.7:1})}>
   <Still owner={owner} project={c.project.id} file={c.file} length={c.duration}/>
   <View style={{position:'absolute',left:6,bottom:6,paddingHorizontal:7,paddingVertical:2,borderRadius:9,backgroundColor:'rgba(20,20,18,.72)'}}><Text maxFontSizeMultiplier={1.2} style={{fontSize:12,fontWeight:'600',color:day.onCamera,fontVariant:['tabular-nums']}}>{clock(c.duration)}</Text></View>
  </Pressable>)}</View>
  {now&&<Sheet title="B-roll" close={()=>setOpen(null)}>
   <LocalPreview portrait owner={owner} project={now.project.id} file={now.file} height={Math.min(420,height*0.46)}/><ErrorText message={error}/>
   {now.shelf?<Button secondary label="Delete" onPress={()=>sure('Delete this clip?',()=>void takeOff(owner,api,now.id).then(()=>setOpen(null)).catch(()=>setError('That didn’t delete. Try again.')))}/>
    :<><Text own style={[styles.dim,{textAlign:'center'}]}>in {title(now)}</Text><Button secondary label="Open the video" onPress={()=>{setOpen(null);router.push({pathname:'/studio/[project]',params:{project:now.project.id}});}}/></>}
  </Sheet>}
 </>;
}
