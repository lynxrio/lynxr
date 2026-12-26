import {useEffect,useRef,useState} from 'react';
import {Alert,FlatList,Modal,Pressable,View,useWindowDimensions} from 'react-native';
import {useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useVideoPlayer,VideoView} from 'expo-video';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {SymbolViewProps} from 'expo-symbols';
import {haptic} from '../haptics';
import {useReducedMotion} from '../motion';
import type {Ref} from '../saved-videos';
import {day,desktop} from '../theme';
import {ErrorText,Icon,Text,color,styles} from '../ui';
import {Poster} from './Poster';
type Mark=(of:Ref,how:'like'|'unlike'|'remove')=>Promise<unknown>;
const light=day.onCamera,shade='rgba(20,20,18,.55)',name=(r:Ref)=>r.title||(r.who?`${r.who} on ${r.from}`:`${r.from} video`);
/** On a picture it needs a dark ground of its own. On the page it is like every other button. */
function Round({icon,label,on,page=false,press}:{icon:SymbolViewProps['name'];label:string;on?:boolean;page?:boolean;press:()=>void}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={on===undefined?undefined:{selected:on}} onPress={press} style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:page?color.softInk:shade,opacity:pressed?0.55:1})}><Icon name={icon} fallback="•" size={19} tint={on?day.gum:page?color.ink:light}/></Pressable>;
}
/** The videos they put in, like the grid on a profile. A heart keeps the ones they like easy to find, and pressing one opens them all to scroll through. */
export function SavedVideos({all,mark}:{all:Ref[];mark:Mark}){
 const {width}=useWindowDimensions(),[only,setOnly]=useState(false),[open,setOpen]=useState<string[]|null>(null),[error,setError]=useState<string|null>(null),w=Math.floor((width-44-10)/2);
 const liked=all.filter(r=>r.liked),some=only&&all.length>1?liked:all;
 const heart=(r:Ref)=>{haptic('tap');setError(null);void mark(r,r.liked?'unlike':'like').catch(()=>setError('That didn’t save. Try again.'));};
 return <View style={{gap:14}}>
  {all.length>1&&<View style={{flexDirection:'row',gap:6}}>{([[false,'All',all.length],[true,'Liked',liked.length]] as const).map(([v,label,n])=>{const on=(only&&all.length>1)===v;return <Pressable key={label} accessibilityRole="tab" accessibilityState={{selected:on}} accessibilityLabel={`${label}, ${n}`} onPress={()=>{haptic('tick');setOnly(v);}} style={{minHeight:44,paddingHorizontal:16,justifyContent:'center',borderRadius:22,backgroundColor:on?color.fill:color.softInk}}><Text style={{fontSize:15,fontWeight:'500',color:on?color.onFill:color.ink}}>{label} {n}</Text></Pressable>;})}</View>}
  <ErrorText message={error}/>
  {!some.length&&<Text style={[styles.dim,{paddingTop:24,textAlign:'center'}]}>Tap the heart on a video to keep it here</Text>}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{some.map(r=><View key={r.url} style={{width:w}}>
   <Pressable accessibilityRole="button" accessibilityLabel={name(r)} accessibilityHint="Opens it. Scroll for the next one" onPress={()=>{haptic('tick');const at=some.indexOf(r);setOpen([r.url,...some.slice(at+1).map(x=>x.url),...some.slice(0,at).map(x=>x.url)]);}} style={({pressed})=>({width:w,height:w/0.66,borderRadius:18,overflow:'hidden',opacity:pressed?0.7:1})}><Poster of={r}/></Pressable>
   <View style={{position:'absolute',right:8,top:8}}><Round icon={r.liked?'heart.fill':'heart'} label={`Like ${name(r)}`} on={r.liked} press={()=>heart(r)}/></View>
   {!!r.title&&<Text own numberOfLines={2} style={[styles.dim,{paddingTop:6,paddingHorizontal:2}]}>{r.title}</Text>}
  </View>)}</View>
  {open&&<Feed all={open.flatMap(u=>all.find(r=>r.url===u)??[])} mark={(of,how)=>mark(of,how).catch(e=>{if(how==='remove')setError('That didn’t come out. Try again.');throw e;})} close={()=>setOpen(null)}/>}
 </View>;
}
/** One at a time, up for the next, starting with the one they pressed. */
function Feed({all,mark,close}:{all:Ref[];mark:Mark;close:()=>void}){
 const reduced=useReducedMotion(),inset=useSafeAreaInsets(),{width,height}=useWindowDimensions(),[at,setAt]=useState(0);
 useEffect(()=>{if(!all.length)close();},[all.length]);
 return <Modal visible animationType={reduced?'none':'slide'} onRequestClose={close}><View style={{flex:1,backgroundColor:desktop.bg}}>
  <FlatList data={all} keyExtractor={r=>r.url} pagingEnabled showsVerticalScrollIndicator={false} windowSize={3} initialNumToRender={1} getItemLayout={(_,i)=>({length:height,offset:height*i,index:i})}
   onMomentumScrollEnd={e=>setAt(Math.round(e.nativeEvent.contentOffset.y/height))} renderItem={({item,index})=><Slide of={item} on={index===at} width={width} height={height} top={inset.top} bottom={inset.bottom} mark={mark} close={close}/>}/>
  <View style={{position:'absolute',left:14,top:inset.top+4}}><Round icon="chevron.left" label="Back" press={close}/></View>
 </View></Modal>;
}
function Slide({of,on,width,height,top,bottom,mark,close}:{of:Ref;on:boolean;width:number;height:number;top:number;bottom:number;mark:Mark;close:()=>void}){
 const router=useRouter(),[error,setError]=useState<string|null>(null),low=112+Math.max(bottom,12),tall=height-top-low,go=(to:Parameters<typeof router.push>[0])=>{close();router.push(to);};
 const keep=(how:'like'|'unlike'|'remove')=>{setError(null);void mark(of,how).catch(()=>setError('That didn’t save. Try again.'));};
 const watch=()=>void WebBrowser.openBrowserAsync(of.url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN}).catch(()=>setError('That video didn’t open. Try again.'));
 return <View style={{width,height,paddingTop:top}}>
  <View style={{height:tall,width:Math.min(width,tall*9/16),alignSelf:'center',borderRadius:24,overflow:'hidden'}}>
   {of.clip?<><Poster of={of} fit="contain"/>{on&&<Playing uri={of.clip}/>}</>:<><Poster of={of} fit="contain"/><Pressable accessibilityRole="button" accessibilityLabel={`Watch it on ${of.from}`} onPress={watch} style={({pressed})=>({position:'absolute',inset:0,alignItems:'center',justifyContent:'flex-end',paddingBottom:28,opacity:pressed?0.55:1})}><View style={{minHeight:44,paddingHorizontal:20,borderRadius:22,justifyContent:'center',backgroundColor:shade}}><Text own style={{fontSize:15,fontWeight:'600',color:light}}>watch on {of.from}</Text></View></Pressable></>}
  </View>
  <View style={{height:low,paddingHorizontal:18,paddingTop:14,gap:12}}>
   <Text own accessibilityLiveRegion="polite" numberOfLines={1} style={{fontSize:16,fontWeight:'600'}}>{error??name(of)}</Text>
   <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
    <Round page icon={of.liked?'heart.fill':'heart'} label="Like it" on={of.liked} press={()=>{haptic('tap');keep(of.liked?'unlike':'like');}}/>
    {!!of.clip&&<Round page icon="arrow.up.right" label={`Open it on ${of.from}`} press={watch}/>}
    <Round page icon="trash" label="Take it out" press={()=>Alert.alert('Take this video out?','A script you made from it stays.',[{text:'Keep it',style:'cancel'},{text:'Take it out',style:'destructive',onPress:()=>keep('remove')}])}/>
    <Pressable accessibilityRole="button" onPress={()=>of.script?go({pathname:'/scripts/[id]',params:{id:of.script}}):go({pathname:'/create',params:{url:of.url}})} style={({pressed})=>({flex:1,minHeight:50,borderRadius:25,alignItems:'center',justifyContent:'center',backgroundColor:color.fill,opacity:pressed?0.7:1})}><Text maxFontSizeMultiplier={1.2} style={{fontSize:16,fontWeight:'700',color:color.onFill}}>{of.script?'Read the script':'Make it a script'}</Text></Pressable>
   </View>
  </View>
 </View>;
}
/** Lynxr's own copy, playing on its own while it is on screen. A tap stops it and starts it. */
function Playing({uri}:{uri:string}){
 const player=useVideoPlayer({uri},p=>{p.loop=true;p.play();}),[still,setStill]=useState(false),[ready,setReady]=useState(false),paused=useRef(false);
 useEffect(()=>{const s=player.addListener('statusChange',e=>setReady(e.status==='readyToPlay'));return()=>s.remove();},[player]);
 return <Pressable accessibilityRole="button" accessibilityLabel={still?'Play':'Pause'} onPress={()=>{paused.current=!paused.current;setStill(paused.current);if(paused.current)player.pause();else player.play();}} style={{position:'absolute',inset:0,alignItems:'center',justifyContent:'center'}}>
  <VideoView allowsVideoFrameAnalysis={false} player={player} nativeControls={false} contentFit="contain" style={{position:'absolute',width:'100%',height:'100%',opacity:ready?1:0}}/>
  {still&&<View style={{width:72,height:72,borderRadius:36,alignItems:'center',justifyContent:'center',backgroundColor:shade}}><Icon name="play.fill" fallback="▶" size={28} tint={light}/></View>}
 </Pressable>;
}
