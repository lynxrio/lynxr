import {useEffect,useRef} from 'react';
import {Animated,Easing,View,useColorScheme} from 'react-native';
import {useReducedMotion} from '../motion';
import {blobTint,whole} from './look';
// Part of a true circle that breathes: slow swells of different widths travel along its edge at different speeds, some each way, a few
// points high at most, so it is alive and still reads as round. The edge is a fan of round-ended fingers packed closer than the eye can pick out,
// each riding in and out on the same waves. The deepest dip is still wider than a fingertip, so there is never a corner.
// All the way round: on home he is in the middle of the page.
const waves=[{count:2,height:0.004,ms:31000,way:1,shift:0.9},{count:3,height:0.003,ms:37000,way:-1,shift:0.4},{count:5,height:0.001,ms:29000,way:1,shift:2.1},{count:4,height:0.001,ms:23000,way:-1,shift:4.4}] as const;
const from=0,to=357,round=0,gap=3,samples=36,tip=0.13,finger=0.36,ride=0.372;
/** How far the edge reaches at rest, as a share of its size. */
export const reach=ride+tip/2;
const steps=Array.from({length:samples+1},(_,i)=>i/samples),fan=(a:number,b:number)=>Array.from({length:Math.floor((b-a)/gap)+1},(_,i)=>a+i*gap),angles=fan(from,to),wider=fan(from-round,to+round);
const along=(angle:number,stops:readonly (readonly [number,number])[])=>{const i=Math.max(1,stops.findIndex(s=>s[0]>=angle)),[a,x]=stops[i-1]!,[b,y]=stops[i]!;return x+(y-x)*(angle-a)/(b-a);};
// Each is a few settings around the edge, rounded together: joined straight, every setting showed up as a corner.
const smooth=(f:(angle:number)=>number)=>(angle:number)=>{let sum=0,all=0;for(let d=-30;d<=30;d+=2){const w=Math.exp(-((d/11)**2)/2);sum+=w*f(angle+d);all+=w;}return sum/all;};
// Contained: calmer and shorter beside the bottom bar, and always enough of it around the guy.
const freedom=smooth(angle=>along(angle,[[130,0.45],[165,0.5],[198,0.6],[232,0.95],[270,1],[320,0.9]]));
/** Round (owner, 2026-12-24: "make it more circular"): the same distance from the corner all the way along. */
const lean=(_angle:number)=>0.006;
/** The shade goes all the way to that edge. Any less left a thin white ring around it. */
const rim=reach+0.006;
// One clock for every blob on screen, so the one that spills over the page starts as the exact shape of the one it covers.
const times=waves.map(()=>new Animated.Value(0));
let showing=0,running:Animated.CompositeAnimation[]=[];
function hold(){
 // Steady time, because each wave is already a sine: easing on top would make it stop and start.
 if(!showing++){running=times.map((t,i)=>{t.setValue(0);return Animated.loop(Animated.timing(t,{toValue:1,duration:waves[i]!.ms,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));});running.forEach(a=>a.start());}
 return()=>{if(!--showing){running.forEach(a=>a.stop());running=[];times.forEach(t=>t.setValue(0));}};
}
// Pouring in from the corner, like something thick let go of: it runs along the bottom of the screen and up the side first, the middle fills in
// behind, and all of it goes a little too far and sinks back. Each finger has its own start and its own pull, so it is never a circle.
const tongue=smooth(angle=>Math.min(1,Math.exp(-(((angle-181)/17)**2))+0.8*Math.exp(-(((angle-262)/15)**2))+0.25*Math.exp(-(((angle-222)/10)**2))));
const flow=(s:number,angle:number)=>{const ahead=tongue(angle),t=Math.max(0,(s-0.2*(1-ahead))/(1-0.2*(1-ahead))),slow=t**1.35;return t>=1?1:1-Math.exp(-(4.6+1.8*ahead)*slow)*Math.cos((5.2+1.6*ahead)*slow);};
const empty=(ride+tip/2)+0.03;
/**
 * `pour` runs 0 to 1, evenly, as he arrives on the screen: none of him, then him.
 * `spill` runs 0 to 1 as the blob floods the page: the edge bulges unevenly on the way, so it pours instead of growing as a circle.
 * `loose` runs 0 to 1 from a plain circle to its own loose edge, for something round turning into it.
 */
export function Blob({size,spill,loose,pour,tint=blobTint,lit=whole}:{size:number;pour?:Animated.Value;spill?:Animated.Value;loose?:Animated.AnimatedInterpolation<number>;tint?:string;lit?:boolean}){
 // A shadow is only colored in once, so unlike the rest it has to be told when the phone changes. At night it is a faint glow.
 const night=useColorScheme()==='dark';
 const reduced=useReducedMotion(),edge=useRef<{size:number;out:ReturnType<typeof Animated.add>[]}|null>(null),all=loose?wider:angles;
 useEffect(()=>reduced?undefined:hold(),[reduced]);
 if(edge.current?.size!==size)edge.current={size,out:all.map(angle=>{
  const turn=angle*Math.PI/180,free=size*freedom(angle),off=size*lean(angle);
  const [a,b,c,d]=waves.map((w,i)=>times[i]!.interpolate({inputRange:steps,outputRange:steps.map(s=>free*w.height*Math.sin(w.count*turn+w.way*s*2*Math.PI+w.shift)+(i?0:off))}));
  const wander=Animated.add(Animated.add(a!,b!),Animated.add(c!,d!)),bulge=size*0.028*Math.sin(4*turn+1.1),still=size*(ride-(finger-tip)/2);
  const rest=Animated.add(loose?Animated.multiply(wander,loose):wander,spill?spill.interpolate({inputRange:[0,0.45,1],outputRange:[still,still+bulge,still+bulge]}):still);
  return pour?Animated.add(rest,pour.interpolate({inputRange:steps,outputRange:steps.map(s=>size*empty*(flow(s,angle)-1)),extrapolate:'clamp'})):rest;
 })};
 const filled=pour?{transform:[{scale:pour.interpolate({inputRange:steps,outputRange:steps.map(s=>Math.max(0.001,Math.min(1,flow(s,222)*1.02-0.02))),extrapolate:'clamp'})}]}:undefined;
 const disc=(share:number)=>({position:'absolute',width:size*share,height:size*share,left:size*(1-share)/2,top:size*(1-share)/2,borderRadius:size*share/2,backgroundColor:tint} as const);
 // White on a nearly white page: a shadow that follows the edge as it moves, and shade gathering low on his far side, like a ball.
 return <View pointerEvents="none" accessible={false} style={[{width:size,height:size},lit&&{shadowColor:night?'#d9cfc6':'#1e1b18',shadowOpacity:0.3,shadowRadius:Math.min(26,size*0.13),shadowOffset:{width:0,height:8}}]}>
  {/* Nearly all of him, just inside his edge at its lowest, so the side without fingers is round too. */}
  <Animated.View style={[disc(reach*2-0.04),filled]}/>
  {/* While it is still a circle, all of it shows, not just the quarter with an edge. The edge runs a little further round to meet it. */}
  {loose&&<Animated.View style={[disc(reach*2),{transform:[{scale:loose.interpolate({inputRange:[0,1],outputRange:[1,0.7],extrapolateLeft:'clamp'})}]}]}/>}
  {edge.current.out.map((out,i)=><Animated.View key={all[i]} style={{position:'absolute',width:size*finger,height:size*tip,left:size*(1-finger)/2,top:size*(1-tip)/2,borderRadius:size*tip/2,backgroundColor:tint,transform:[{rotate:`${all[i]}deg`},{translateX:out}]}}/>)}
  {lit&&<Animated.View style={{...filled,opacity:spill?spill.interpolate({inputRange:[0,1],outputRange:[1,0.35]}):1,position:'absolute',width:size*rim*2,height:size*rim*2,left:size*(0.5-rim),top:size*(0.5-rim),borderRadius:size*rim,backgroundImage:'radial-gradient(circle at 34% 26%, rgba(222, 217, 212, 0) 46%, rgba(222, 217, 212, .28) 72%, rgba(214, 208, 203, .75) 100%)'} as never}/>}
 </View>;
}
