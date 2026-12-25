import {useEffect,useMemo,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,PanResponder,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {FullWindowOverlay} from 'react-native-screens';
import type {SymbolViewProps} from 'expo-symbols';
import {haptic} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {adapt} from '../adapt';
import {desktop} from '../theme';
import {Icon,Text,color} from '../ui';
import {none} from './brand-of';
import {brandPick,choose,files,kindName,moved,steps,type Choice,type Kind} from './folder-choice';
import {FolderFace,Rock,folderSize,type Folder} from './Folders';
import {useFront} from './front';
import {useHold} from './stay';
const icons:Record<Kind,SymbolViewProps['name']>={saved:'heart',videos:'video',broll:'film',sfx:'speaker.wave.2',pack:'music.note.list',voice:'mic',scripts:'doc.text',finished:'checkmark.circle',film:'camera',edit:'scissors',post:'paperplane'};
type Spot={y:number;left:number};
/** The three folders on home. Held, they come loose where they are, like apps on a home screen: drag one to move it, or tap one and what it can be comes out of it (owner, 2026-12-24). */
export function HomeFolders({owner,width,now,look,brands,pick,held,add}:{owner:string;width:number;now:Choice[];look:(c:Choice)=>Folder;brands:{id:string;name:string}[];pick:(next:Choice[])=>void;held:()=>void;add:(at:number)=>void}){
 const {w,h}=folderSize(width,now.length),step=(width-w)/(now.length-1),row=useRef<ComponentRef<typeof View>>(null),screen=useWindowDimensions(),front=useFront();
 const [loose,setLoose]=useState(false),[open,setOpen]=useState<number|null>(null),[drag,setDrag]=useState<{from:number;to:number}|null>(null),[spot,setSpot]=useState<Spot|null>(null);
 useHold(loose);
 const done=()=>{setLoose(false);setOpen(null);setDrag(null);};
 useEffect(()=>{if(!front)done();},[front]);
 const wait=useRef<ReturnType<typeof setTimeout>|null>(null),stopWaiting=()=>{if(wait.current)clearTimeout(wait.current);wait.current=null;};
 useEffect(()=>stopWaiting,[]);
 const hold=(at:number)=>{
  if(loose){stopWaiting();setOpen(at);return;}haptic('hit');held();setLoose(true);AccessibilityInfo.announceForAccessibility('Changing your folders');
  row.current?.measureInWindow((x,y)=>setSpot({y,left:((x%screen.width)+screen.width)%screen.width}));
  // They start to shake first, then the choices come out. Not if it is already being dragged.
  stopWaiting();wait.current=setTimeout(()=>{wait.current=null;setOpen(at);},260);
 };
 const x=useRef(new Animated.Value(0)).current,y=useRef(new Animated.Value(0)).current;
 const put=(from:number,to:number)=>{if(from!==to)pick(moved(now,from,to));};
 const live=useRef({loose,step,w,n:now.length,put,drag});live.current={loose,step,w,n:now.length,put,drag};
 const pan=useMemo(()=>{
  const drop=(keep:boolean)=>{const d=live.current.drag;setDrag(null);if(d&&keep){haptic('tap');live.current.put(d.from,d.to);}};
  return PanResponder.create({
   onMoveShouldSetPanResponderCapture:(_,g)=>live.current.loose&&Math.hypot(g.dx,g.dy)>6,onPanResponderTerminationRequest:()=>false,
   onPanResponderGrant:(_,g)=>{const {step,w,n}=live.current,left=g.x0-side.current,from=Math.max(0,Math.min(n-1,Math.floor((left+(step-w)/2)/step)));stopWaiting();setOpen(null);x.setValue(from*step);y.setValue(0);setDrag({from,to:from});haptic('tick');},
   onPanResponderMove:(_,g)=>{const d=live.current.drag;if(!d)return;const {step,n}=live.current;x.setValue(d.from*step+g.dx);y.setValue(g.dy);const to=Math.max(0,Math.min(n-1,Math.round(d.from+g.dx/step)));if(to!==d.to){haptic('tick');const next={from:d.from,to};live.current.drag=next;setDrag(next);}},
   onPanResponderRelease:()=>drop(true),onPanResponderTerminate:()=>drop(false)});
 },[x,y]);
 const side=useRef(0);side.current=spot?.left??(screen.width-width)/2;
 const order=drag?moved(now,drag.from,drag.to):now;
 return <>
  <View ref={row} collapsable={false} {...pan.panHandlers} style={{width,height:h}}>
   {now.map((c,i)=>{const f=look(c),mine=drag?.from===i;return <Place key={c} at={order.indexOf(c)*step} w={w} h={h} held={mine?{x,y}:null}>
    <Rock on={loose} i={i}><FolderFace owner={owner} w={w} folder={{...f,open:loose?()=>{haptic('tick');stopWaiting();setOpen(o=>o===i?null:i);}:f.open,hold:()=>hold(i)}}
     hint={loose?'Shows what it can be':undefined} moves={loose?{left:i>0?()=>put(i,i-1):undefined,right:i<now.length-1?()=>put(i,i+1):undefined}:undefined}/></Rock>
   </Place>;})}
  </View>
  {loose&&spot&&<FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}><View pointerEvents="box-none" style={{flex:1}}>
   <Veil on={open!==null&&!drag} above={spot.y-22} below={spot.y+h+12}/>
   {/* Anywhere else closes the choices, then puts the folders back. The folders themselves are left uncovered. */}
   {([{top:0,height:Math.max(0,spot.y-22)},{top:spot.y+h+4,bottom:0}] as const).map((s,i)=><Pressable key={i} accessible={false} onPress={()=>{if(open!==null)setOpen(null);else done();}} style={{position:'absolute',left:0,right:0,...s}}/>)}
   <Done press={done}/>
   {open!==null&&!drag&&<Options key={open} top={spot.y+h+14} middle={spot.left+open*step+w/2} now={now[open]!} brands={brands} choose={c=>{haptic('tap');if(c!==now[open])pick(choose(now,open,c));setOpen(null);}} add={()=>{const at=open;done();add(at);}}/>}
  </View></FullWindowOverlay>}
 </>;
}
/** Where one is in the row. It slides when its place changes, and follows the finger while it is held. */
export function Place({at,top=0,w,h,held,children}:{at:number;/** And how far down, where there is more than one row. */top?:number;w:number;h:number;held:{x:Animated.Value;y:Animated.Value}|null;children:ReactNode}){
 const reduced=useReducedMotion(),x=useRef(new Animated.Value(at)).current,y=useRef(new Animated.Value(top)).current,was=useRef(held),up=useRef(new Animated.Value(1)).current;
 useEffect(()=>{
  // Let go: it carries on from where the finger left it.
  if(was.current&&!held){was.current.x.stopAnimation(v=>x.setValue(v));was.current.y.stopAnimation(v=>y.setValue(v));}
  was.current=held;
  Animated.timing(up,{toValue:held?1.08:1,duration:reduced?0:160,easing:settle,useNativeDriver:false,isInteraction:false}).start();
  if(held)return;
  const go=(v:Animated.Value,toValue:number)=>Animated.timing(v,{toValue,duration:reduced?0:280,easing:settle,useNativeDriver:false,isInteraction:false});
  const a=Animated.parallel([go(x,at),go(y,top)]);a.start();return()=>a.stop();
 },[at,top,held===null,reduced]);
 return <Animated.View style={{position:'absolute',left:0,top:0,width:w,height:h,zIndex:held?2:0,transform:[{translateX:held?held.x:x},{translateY:held?held.y:y},{scale:up}]}}>{children}</Animated.View>;
}
/** Everything but the folders steps back while there is something to choose. */
function Veil({on,above,below}:{on:boolean;above:number;below:number}){
 const reduced=useReducedMotion(),t=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.timing(t,{toValue:on?1:0,duration:reduced?0:220,useNativeDriver:true});a.start();return()=>a.stop();},[on]);
 return <Animated.View pointerEvents="none" style={{position:'absolute',inset:0,opacity:t}}>{([{top:0,height:Math.max(0,above)},{top:below,bottom:0}] as const).map((s,i)=><View key={i} style={{position:'absolute',left:0,right:0,...s,backgroundColor:adapt('rgba(255,253,251,.82)','rgba(21,20,19,.82)')}}/>)}</Animated.View>;
}
const pop=desktop.surface,shadow='0px 10px 34px rgba(20, 30, 40, .2)';
export function Done({press}:{press:()=>void}){
 const {top}=useSafeAreaInsets(),{height}=useWindowDimensions();
 return <Pressable accessibilityRole="button" onPress={press} style={({pressed})=>({zIndex:1,position:'absolute',right:18,top:top+(height<700?3:11),minHeight:44,paddingHorizontal:20,borderRadius:22,justifyContent:'center',backgroundColor:color.fill,opacity:pressed?0.7:1})}><Text maxFontSizeMultiplier={1.2} style={{fontSize:15,fontWeight:'600',color:color.onFill}}>Done</Text></Pressable>;
}
/** What one can be, coming out of it with an arrow that points at it. */
function Options({top,middle,now,brands,choose,add}:{top:number;middle:number;now:Choice;brands:{id:string;name:string}[];choose:(c:Choice)=>void;add:()=>void}){
 const {width,height}=useWindowDimensions(),{bottom}=useSafeAreaInsets(),reduced=useReducedMotion(),wide=Math.min(260,width-32),left=Math.max(16,Math.min(width-16-wide,middle-wide/2)),point=middle-left,t=useRef(new Animated.Value(reduced?1:0)).current;
 useEffect(()=>{if(reduced)return;const a=Animated.timing(t,{toValue:1,duration:300,easing:spring,useNativeDriver:true});a.start();return()=>a.stop();},[]);
 const line=(c:Choice|'add',label:string,icon:SymbolViewProps['name'],own=false)=>{const on=c===now;return <Pressable key={c} accessibilityRole="button" accessibilityLabel={label} accessibilityState={c==='add'?undefined:{selected:on}} onPress={()=>c==='add'?add():choose(c)} style={({pressed})=>({minHeight:46,paddingHorizontal:18,flexDirection:'row',alignItems:'center',gap:13,backgroundColor:pressed?color.softInk:'transparent'})}>
  <View style={{width:22,alignItems:'center'}}><Icon name={icon} fallback="•" size={17}/></View><Text own={own} numberOfLines={1} style={{flex:1,fontSize:16}}>{label}</Text>{on&&<Icon name="checkmark" fallback="✓" size={14}/>}
 </Pressable>;};
 const cut=(key:string)=><View key={key} style={{height:1,marginVertical:6,marginHorizontal:18,backgroundColor:color.edge}}/>;
 return <Animated.View style={{zIndex:2,position:'absolute',top,left,width:wide,opacity:t.interpolate({inputRange:[0,0.4],outputRange:[0,1],extrapolate:'clamp'}),transformOrigin:[point,-10,0],transform:[{scale:t.interpolate({inputRange:[0,1],outputRange:[0.2,1]})}]}}>
  <View style={{position:'absolute',left:point-10,top:-7,width:20,height:20,borderRadius:5,backgroundColor:pop,boxShadow:shadow,transform:[{rotate:'45deg'}]}}/>
  <View style={{borderRadius:24,backgroundColor:pop,boxShadow:shadow}}><View style={{borderRadius:24,overflow:'hidden',backgroundColor:pop}}>
   <ScrollView style={{maxHeight:Math.max(180,height-top-Math.max(bottom,16)-12)}} contentContainerStyle={{paddingVertical:8}} ref={r=>{if(r)setTimeout(()=>r.flashScrollIndicators(),350);}}>
    {files.map(k=>line(k,kindName[k],icons[k]))}{cut('a')}
    {brands.map(b=>line(brandPick(b.id),b.name,'folder',true))}{line(brandPick(none),'General','folder')}{line('add','New brand','plus')}{cut('b')}
    {steps.map(k=>line(k,kindName[k],icons[k]))}
   </ScrollView>
  </View></View>
 </Animated.View>;
}
