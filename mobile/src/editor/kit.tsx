import {useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Animated,PanResponder,View,type StyleProp,type ViewStyle} from 'react-native';
import type {SymbolViewProps} from 'expo-symbols';
import {haptic} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {adapt} from '../adapt';
import {day,desktop} from '../theme';
import {Icon,Press,Text} from '../ui';
/** Light or dark with the phone, like every other page. */
export const ink=desktop.text,dim=desktop.muted,ground=adapt(day.bg,day.camera),tile=adapt(day.surface2,'#2a2926'),raised=adapt('#dedbd4','#3a3835'),sheet=adapt('#f7f6f3','#1e1d1b'),pink=day.gum;
/** The same day and night: on the video, on the pink and on the colored bars, which don't change. */
export const light=day.onCamera,black=day.camera;
/** Each kind of thing on the timeline has its own color. */
export const tint={words:'#f7a9cb',sounds:'#a9c8ff',effects:'#f4d77a',overlays:'#a8dcb8'} as const;
export type Glyph=SymbolViewProps['name'];
/** Where the playhead is. Kept outside React, since it moves on every frame. */
export class Playhead{
 time=0;private all=new Set<()=>void>();
 set(t:number){if(t===this.time)return;this.time=t;this.all.forEach(f=>f());}
 subscribe=(f:()=>void)=>{this.all.add(f);return()=>{this.all.delete(f);};};
}
/** Something worked out from the playhead. It only draws again when that changes. */
export function useAt<T extends string|number|boolean|null>(head:Playhead,read:(time:number)=>T):T{return useSyncExternalStore(head.subscribe,()=>read(head.time));}
export function Round({icon,label,onPress,size=40,fill=tile,tone=ink,glyph=18,disabled,style}:{icon:Glyph;label:string;onPress:()=>void;size?:number;fill?:string;tone?:string;glyph?:number;disabled?:boolean;style?:StyleProp<ViewStyle>}){
 return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled} hitSlop={Math.max(0,(44-size)/2)} onPress={onPress}
  style={[{width:size,height:size,borderRadius:size/2,backgroundColor:fill,alignItems:'center',justifyContent:'center'},style]}><View style={{opacity:disabled?0.35:1}}><Icon name={icon} fallback="•" size={glyph} tint={tone}/></View></Press>;
}
/** One tool in the row at the bottom: a picture over its name. */
export function Tool({icon,label,onPress,disabled,on,danger}:{icon:Glyph;label:string;onPress:()=>void;disabled?:boolean;on?:boolean;danger?:boolean}){
 return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled,selected:!!on}} disabled={disabled} onPress={()=>{haptic('tick');onPress();}}
  style={{minWidth:66,height:58,paddingHorizontal:6,borderRadius:14,backgroundColor:on?raised:tile,alignItems:'center',justifyContent:'center',gap:5}}>
  <View style={{alignItems:'center',gap:5,opacity:disabled?0.38:1}}><Icon name={icon} fallback="•" size={20} tint={danger?desktop.bad:ink}/><Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={{fontSize:12,fontWeight:'500',color:danger?desktop.bad:ink}}>{label}</Text></View>
 </Press>;
}
/** What opens in place of the timeline for one tool. It slides up over it, and the video stays where it is. */
export function Panel({title,done,left,height,children}:{title:string;done:()=>void;left?:ReactNode;height:number;children:ReactNode}){
 const reduced=useReducedMotion(),rise=useRef(new Animated.Value(reduced?1:0)).current;
 useEffect(()=>{if(reduced)return;const a=Animated.timing(rise,{toValue:1,duration:280,easing:settle,useNativeDriver:true});a.start();return()=>a.stop();},[rise,reduced]);
 const y=useMemo(()=>rise.interpolate({inputRange:[0,1],outputRange:[60,0]}),[rise]);
 return <Animated.View style={{height,opacity:rise,transform:[{translateY:y}],backgroundColor:sheet,borderTopLeftRadius:22,borderTopRightRadius:22,paddingTop:6}}>
  <View style={{height:48,flexDirection:'row',alignItems:'center',paddingHorizontal:8}}>
   <View style={{flex:1,alignItems:'flex-start',paddingLeft:8}}>{left}</View>
   <Text accessibilityRole="header" style={{fontSize:16,fontWeight:'700'}}>{title}</Text>
   <View style={{flex:1,alignItems:'flex-end'}}><Round icon="checkmark" label="Done" size={44} fill="transparent" glyph={19} onPress={done}/></View>
  </View>
  <View style={{flex:1}}>{children}</View>
 </Animated.View>;
}
/** A thumb or a fill that follows the finger. `at` and `move` are 0 to 1 across it. */
function useSlide(at:number,move:(v:number)=>void,end?:()=>void){
 const wide=useRef(1),now=useRef({at,move,end}),from=useRef(0);now.current={at,move,end};
 const pan=useMemo(()=>PanResponder.create({onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:e=>{from.current=Math.min(1,Math.max(0,e.nativeEvent.locationX/wide.current));now.current.move(from.current);},
  onPanResponderMove:(_,g)=>now.current.move(Math.min(1,Math.max(0,from.current+g.dx/wide.current))),
  onPanResponderRelease:()=>now.current.end?.(),onPanResponderTerminate:()=>now.current.end?.()}),[]);
 return {pan,onLayout:(e:{nativeEvent:{layout:{width:number}}})=>{wide.current=e.nativeEvent.layout.width||1;}};
}
/** A thick bar that fills up, like the volume on a phone. */
export function Fill({label,said,icon,value,min=0,max=1,onChange,onEnd,show}:{label:string;said?:string;icon?:Glyph;value:number;min?:number;max?:number;onChange:(v:number)=>void;onEnd?:()=>void;show:(v:number)=>string}){
 const at=(value-min)/(max-min),{pan,onLayout}=useSlide(at,v=>onChange(min+v*(max-min)),onEnd),nudge=(d:number)=>{onChange(Math.min(max,Math.max(min,value+d*(max-min)/20)));onEnd?.();};
 return <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
  {said&&<Text style={{width:66,fontSize:15,color:ink}}>{said}</Text>}
  <View {...pan.panHandlers} onLayout={onLayout} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{text:show(value)}} accessibilityActions={[{name:'increment'},{name:'decrement'}]} onAccessibilityAction={e=>nudge(e.nativeEvent.actionName==='increment'?1:-1)}
   style={{flex:1,height:46,borderRadius:23,backgroundColor:tile,overflow:'hidden'}}>
   <View pointerEvents="none" style={{position:'absolute',left:0,top:0,bottom:0,width:`${at*100}%`,backgroundColor:ink}}/>
   {icon&&<View pointerEvents="none" style={{position:'absolute',left:16,top:0,bottom:0,justifyContent:'center'}}><Icon name={icon} fallback="" size={18} tint={at>0.12?ground:dim}/></View>}
  </View>
  <Text style={{width:50,textAlign:'right',fontSize:14,fontVariant:['tabular-nums'],color:ink}}>{show(value)}</Text>
 </View>;
}
/** Speed: marks an even distance apart, though the steps between them are not. */
const marks=[0.1,1,2,5,10];
export const speedAt=(v:number)=>{const x=v*4,i=Math.min(3,Math.floor(x)),raw=marks[i]!+(marks[i+1]!-marks[i]!)*(x-i);return Math.round(raw*10)/10;};
export const placeOf=(s:number)=>{const i=Math.max(0,marks.findLastIndex((m,k)=>k<4&&s>=m));return (i+(s-marks[i]!)/(marks[i+1]!-marks[i]!))/4;};
export function Ruler({value,onChange,onEnd}:{value:number;onChange:(v:number)=>void;onEnd:()=>void}){
 const last=useRef(value),{pan,onLayout}=useSlide(placeOf(value),v=>{const next=speedAt(v);if(next===last.current)return;if(marks.includes(next))haptic('tick');last.current=next;onChange(next);},onEnd);
 return <View style={{gap:14}}>
  <Text style={{alignSelf:'center',fontSize:22,fontWeight:'700',fontVariant:['tabular-nums']}}>{value}x</Text>
  <View {...pan.panHandlers} onLayout={onLayout} accessible accessibilityRole="adjustable" accessibilityLabel="Speed" accessibilityValue={{text:`${value} times`}} accessibilityActions={[{name:'increment'},{name:'decrement'}]}
   onAccessibilityAction={e=>{const d=e.nativeEvent.actionName==='increment'?0.1:-0.1;onChange(Math.min(10,Math.max(0.1,Math.round((value+d)*10)/10)));onEnd();}} style={{height:56,justifyContent:'center'}}>
   <View pointerEvents="none" style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>{Array.from({length:41},(_,i)=><View key={i} style={{width:2,borderRadius:1,height:i%10?10:20,backgroundColor:i%10?raised:dim}}/>)}</View>
   <View pointerEvents="none" style={{position:'absolute',left:`${placeOf(value)*100}%`,width:28,height:28,marginLeft:-14,borderRadius:14,backgroundColor:ink}}/>
  </View>
  <View accessible={false} style={{height:18}}>{marks.map((m,i)=><Text key={m} style={{position:'absolute',width:44,marginLeft:i===0?0:i===4?-44:-22,left:`${i*25}%`,textAlign:i===0?'left':i===4?'right':'center',fontSize:13,color:dim}}>{m}x</Text>)}</View>
 </View>;
}
export function Chip({label,on,onPress,children}:{label:string;on:boolean;onPress:()=>void;children?:ReactNode}){
 return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:on}} onPress={()=>{haptic('tick');onPress();}} style={{minHeight:44,minWidth:64,paddingHorizontal:14,borderRadius:14,borderWidth:2,borderColor:on?ink:'transparent',backgroundColor:tile,alignItems:'center',justifyContent:'center'}}>
  {children??<Text style={{fontSize:14,fontWeight:'600'}}>{label}</Text>}</Press>;
}
export type Pull={dx:number;dy:number;scale:number;turn:number};
/** One finger moves it; two make it bigger and turn it. */
export function usePull(start:()=>void,move:(p:Pull)=>void,end:()=>void,tap?:()=>void){
 const now=useRef({start,move,end,tap}),two=useRef<{far:number;turn:number;x:number;y:number}|null>(null),sum=useRef<Pull>({dx:0,dy:0,scale:1,turn:0}),base=useRef<Pull>({dx:0,dy:0,scale:1,turn:0}),one=useRef<{x:number;y:number}|null>(null),moved=useRef(false);
 now.current={start,move,end,tap};
 return useMemo(()=>PanResponder.create({onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:()=>{two.current=one.current=null;moved.current=false;sum.current=base.current={dx:0,dy:0,scale:1,turn:0};},
  onPanResponderMove:(e,g)=>{
   const t=e.nativeEvent.touches,go=()=>{if(!moved.current){moved.current=true;now.current.start();}now.current.move(sum.current);};
   if(t.length>=2){
    const [a,b]=[t[0]!,t[1]!],far=Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY),turn=Math.atan2(b.pageY-a.pageY,b.pageX-a.pageX)*180/Math.PI,x=(a.pageX+b.pageX)/2,y=(a.pageY+b.pageY)/2;
    if(!two.current){two.current={far,turn,x,y};base.current=sum.current;one.current=null;return;}
    let by=turn-two.current.turn;if(by>180)by-=360;if(by<-180)by+=360;
    sum.current={dx:base.current.dx+x-two.current.x,dy:base.current.dy+y-two.current.y,scale:base.current.scale*far/Math.max(1,two.current.far),turn:base.current.turn+by};go();return;
   }
   const p=t[0];if(!p)return;
   if(two.current||!one.current){if(!two.current&&!moved.current&&Math.hypot(g.dx,g.dy)<4)return;two.current=null;one.current={x:p.pageX,y:p.pageY};base.current=sum.current;return;}
   sum.current={...base.current,dx:base.current.dx+p.pageX-one.current.x,dy:base.current.dy+p.pageY-one.current.y};go();
  },
  onPanResponderRelease:()=>{if(moved.current)now.current.end();else now.current.tap?.();},onPanResponderTerminate:()=>{if(moved.current)now.current.end();}}),[]);
}
export function useLater<T>(value:T,wait:number,now:boolean){
 // While something is dragged the video engine only needs the latest version now and then.
 const [held,setHeld]=useState(value),next=useRef(value),timer=useRef<ReturnType<typeof setTimeout>|null>(null);next.current=value;
 useEffect(()=>{
  if(now){if(timer.current)clearTimeout(timer.current);timer.current=null;setHeld(value);return;}
  timer.current??=setTimeout(()=>{timer.current=null;setHeld(next.current);},wait);
 },[value,wait,now]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 return held;
}
