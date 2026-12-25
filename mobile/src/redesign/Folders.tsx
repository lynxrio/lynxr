import {useEffect,useMemo,useRef,type ReactNode} from 'react';
import {Animated,Easing,Image,Pressable,View} from 'react-native';
import {useReducedMotion} from '../motion';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {Text} from '../ui';
import type {Ref} from '../saved-videos';
import type {Inside} from './folder-choice';
import {Poster} from './Poster';
const back=require('../../assets/home/folder-back.png'),front=require('../../assets/home/folder-front.png');
// The picture is 116 by 93 points with 12 of room around it for its shadow.
const drawn=116,tall=92.8,room=12;
export type Cover={project:string;file:string;start:number};
export type Peek='page'|'wave'|Cover|Ref;
export type Folder={label:string;/** A name they wrote, kept the way they wrote it. */own?:boolean;count:number|null;/** What pokes out of the top. */holds:Peek[];open:()=>void;/** Held down. */hold?:()=>void};
const tilt=[[-6,0.1,0.02],[5,0.5,0.06]] as const;
function Page(){return <View style={{flex:1,backgroundColor:'#fffefb',paddingHorizontal:'12%',paddingTop:'9%',gap:4}}>{[88,70,82].map(w=><View key={w} style={{height:3,width:`${w}%`,borderRadius:2,backgroundColor:'#cfcac2'}}/>)}</View>;}
function Wave(){return <View style={{flex:1,flexDirection:'row',alignItems:'flex-start',justifyContent:'center',gap:3,paddingTop:'14%',backgroundColor:'#fffefb'}}>{[10,18,13,22,15].map((h,i)=><View key={i} style={{width:3,height:h,marginTop:(22-h)/2,borderRadius:2,backgroundColor:'#cfcac2'}}/>)}</View>;}
/** Loose, like icons that can be changed: each rocks a little, out of step with the ones beside it. */
export function Rock({on,i,children}:{on:boolean;i:number;children:ReactNode}){
 const reduced=useReducedMotion(),turn=useRef(new Animated.Value(0)).current,rotate=useMemo(()=>turn.interpolate({inputRange:[-1,1],outputRange:['-1.8deg','1.8deg']}),[turn]);
 useEffect(()=>{if(!on||reduced){turn.setValue(0);return;}const to=(v:number)=>Animated.timing(turn,{toValue:v,duration:118+i*12,easing:Easing.inOut(Easing.sin),useNativeDriver:true,isInteraction:false}),a=Animated.loop(Animated.sequence(i%2?[to(1),to(-1)]:[to(-1),to(1)]));a.start();return()=>a.stop();},[on,reduced,i,turn]);
 return <Animated.View style={{transform:[{rotate}]}}>{children}</Animated.View>;
}
export function folderSize(width:number,n:number){const w=Math.min(132,(width-9*(n-1))/n);return {w,h:tall*w/drawn};}
/** One folder. The name and how many are on the front of it. `moves`: for someone who can't drag. */
export function FolderFace({owner,w,folder:{label,own,count,holds,open,hold},hint,moves,act='Change folder'}:{/** What holding it does, for someone who can't hold. */act?:string;owner:string;w:number;folder:Folder;hint?:string;moves?:{left?:()=>void;right?:()=>void}}){
 const k=w/drawn,h=tall*k,sheet={position:'absolute',left:-room*k,top:-room*k,width:(drawn+room*2)*k,height:(tall+room*2)*k} as const;
 const poke=(key:string|number,i:number,wide:number,inside:ReactNode)=>{const [turn,x,y]=tilt[i]!;return <View key={key} style={{position:'absolute',left:w*(x+(wide>0.4?-0.03*i-0.02:0.03)),top:h*(y-0.17),width:w*wide,height:h*0.72,borderRadius:7,overflow:'hidden',borderWidth:2,borderColor:'#fffefb',backgroundColor:'#fffefb',boxShadow:'0px 1px 3px rgba(20, 30, 40, .2)',transform:[{rotate:`${turn}deg`}]}}>{inside}</View>;};
 const actions=[...hold?[{name:'longpress',label:act}]:[],...moves?.left?[{name:'left',label:'Move left'}]:[],...moves?.right?[{name:'right',label:'Move right'}]:[]];
 return <Pressable accessibilityRole="button" accessibilityLabel={count===null?label:`${label}, ${count}`} accessibilityHint={hint??(hold?'Hold to change what is in it':undefined)} onPress={open} onLongPress={hold} delayLongPress={380} accessibilityActions={actions} onAccessibilityAction={e=>{const n=e.nativeEvent.actionName;(n==='longpress'?hold:n==='left'?moves?.left:moves?.right)?.();}} style={({pressed})=>({width:w,height:h,transform:[{scale:pressed?0.96:1}]})}>
  <Image accessible={false} source={back} style={sheet}/>
  {holds.slice(0,2).map((c,i)=>typeof c==='string'?poke(c+i,i,c==='page'?0.47:0.36,c==='page'?<Page/>:<Wave/>):'url' in c?poke(c.url,i,0.36,<Poster of={c} small/>):poke(c.project+c.file,i,0.36,<TakeCover fill owner={owner} project={c.project} file={c.file} start={c.start}/>))}
  <Image accessible={false} source={front} style={sheet}/>
  <View style={{position:'absolute',left:w*0.095,right:w*0.06,top:h*0.24+8*k}}>
   <Text own={own} maxFontSizeMultiplier={1.25} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{fontSize:16,lineHeight:21,fontWeight:'400',letterSpacing:-0.2,color:desktop.camera}}>{label}</Text>
   {count!==null&&<Text maxFontSizeMultiplier={1.25} style={{fontSize:15,lineHeight:20,fontWeight:'400',color:'#1d3f57',fontVariant:['tabular-nums']}}>{count}</Text>}
  </View>
 </Pressable>;
}
/** What pokes out of a folder with these in it: a video first, then a script. */
export function peek({saved,written,videos,clips,sounds,refs,packCount}:Inside):Peek[]{
 if(packCount)return ['wave','wave'];
 if(refs.length)return refs.slice(0,2);
 const covers=[...videos.slice(0,2).map(p=>({project:p.id,file:p.takes.find(t=>t.state==='ready')?.file??'',start:0})),...clips.slice(0,2).map(c=>({project:c.project.id,file:c.file,start:0}))].filter(c=>c.file),pages=[...saved,...written].slice(0,2).map(()=>'page' as const);
 return [...(covers.length&&pages.length?[pages[0]!,covers[0]!]:[...covers,...pages]),...sounds.slice(0,2).map(()=>'wave' as const)].slice(0,2);
}
