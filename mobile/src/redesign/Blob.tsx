import {useEffect,useRef} from 'react';
import {Animated,Easing,View} from 'react-native';
import {useReducedMotion} from '../motion';
import {blobTint,whole} from './look';
// One loose body with no shape of its own: slow swells of different widths travel along its edge at different speeds, some each way, so
// it bulges here and sinks there and never repeats. The edge is a fan of round-ended fingers packed closer than the eye can pick out,
// each riding in and out on the same waves. The deepest dip is still wider than a fingertip, so there is never a corner.
// Centre it on the bottom right corner of the screen: only that quarter is ever seen, so only that quarter has an edge drawn.
const waves=[{count:2,height:0.056,ms:31000,way:1,shift:0.9},{count:3,height:0.036,ms:37000,way:-1,shift:0.4},{count:5,height:0.002,ms:29000,way:1,shift:2.1},{count:4,height:0.004,ms:23000,way:-1,shift:4.4}] as const;
const from=165,to=285,round=15,gap=1.5,samples=36,tip=0.13,finger=0.36,ride=0.372;
/** How far the edge reaches at rest, as a share of its size. */
export const reach=ride+tip/2;
const steps=Array.from({length:samples+1},(_,i)=>i/samples),fan=(a:number,b:number)=>Array.from({length:Math.floor((b-a)/gap)+1},(_,i)=>a+i*gap),angles=fan(from,to),wider=fan(from-round,to+round);
const along=(angle:number,stops:readonly (readonly [number,number])[])=>{const i=Math.max(1,stops.findIndex(s=>s[0]>=angle)),[a,x]=stops[i-1]!,[b,y]=stops[i]!;return x+(y-x)*(angle-a)/(b-a);};
// Each is a few settings around the edge, rounded together: joined straight, every setting showed up as a corner.
const smooth=(f:(angle:number)=>number)=>(angle:number)=>{let sum=0,all=0;for(let d=-30;d<=30;d+=2){const w=Math.exp(-((d/11)**2)/2);sum+=w*f(angle+d);all+=w;}return sum/all;};
// Contained: calmer and shorter beside the bottom bar, and always enough of it around the guy.
const freedom=smooth(angle=>along(angle,[[130,0.45],[165,0.5],[198,0.6],[232,0.95],[270,1],[320,0.9]]));
const lean=smooth(angle=>along(angle,[[130,-0.045],[198,-0.03],[228,0.004],[285,-0.014],[320,-0.03]])+0.03*Math.exp(-(((angle-226)/55)**2)));
// One clock for every blob on screen, so the one that spills over the page starts as the exact shape of the one it covers.
const times=waves.map(()=>new Animated.Value(0));
let showing=0,running:Animated.CompositeAnimation[]=[];
function hold(){
 // Steady time, because each wave is already a sine: easing on top would make it stop and start.
 if(!showing++){running=times.map((t,i)=>{t.setValue(0);return Animated.loop(Animated.timing(t,{toValue:1,duration:waves[i]!.ms,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));});running.forEach(a=>a.start());}
 return()=>{if(!--showing){running.forEach(a=>a.stop());running=[];times.forEach(t=>t.setValue(0));}};
}
/**
 * `spill` runs 0 to 1 as the blob floods the page: the edge bulges unevenly on the way, so it pours instead of growing as a circle.
 * `loose` runs 0 to 1 from a plain circle to its own loose edge, for something round turning into it.
 */
export function Blob({size,spill,loose,tint=blobTint,lit=whole}:{size:number;spill?:Animated.Value;loose?:Animated.AnimatedInterpolation<number>;tint?:string;lit?:boolean}){
 const reduced=useReducedMotion(),edge=useRef<{size:number;out:ReturnType<typeof Animated.add>[]}|null>(null),all=loose?wider:angles;
 useEffect(()=>reduced?undefined:hold(),[reduced]);
 if(edge.current?.size!==size)edge.current={size,out:all.map(angle=>{
  const turn=angle*Math.PI/180,free=size*freedom(angle),off=size*lean(angle);
  const [a,b,c,d]=waves.map((w,i)=>times[i]!.interpolate({inputRange:steps,outputRange:steps.map(s=>free*w.height*Math.sin(w.count*turn+w.way*s*2*Math.PI+w.shift)+(i?0:off))}));
  const wander=Animated.add(Animated.add(a!,b!),Animated.add(c!,d!)),bulge=size*0.028*Math.sin(4*turn+1.1),still=size*(ride-(finger-tip)/2);
  return Animated.add(loose?Animated.multiply(wander,loose):wander,spill?spill.interpolate({inputRange:[0,0.45,1],outputRange:[still,still+bulge,still+bulge]}):still);
 })};
 const disc=(share:number)=>({position:'absolute',width:size*share,height:size*share,left:size*(1-share)/2,top:size*(1-share)/2,borderRadius:size*share/2,backgroundColor:tint} as const);
 // White on a nearly white page: a shadow that follows the edge as it moves, and shade gathering towards the corner, like the ball he was.
 return <View pointerEvents="none" accessible={false} style={[{width:size,height:size},lit&&{shadowColor:'#603e3a',shadowOpacity:0.26,shadowRadius:18,shadowOffset:{width:0,height:2}}]}>
  <View style={disc(0.5)}/>
  {/* While it is still a circle, all of it shows, not just the quarter with an edge. The edge runs a little further round to meet it. */}
  {loose&&<Animated.View style={[disc(reach*2),{transform:[{scale:loose.interpolate({inputRange:[0,1],outputRange:[1,0.7],extrapolateLeft:'clamp'})}]}]}/>}
  {edge.current.out.map((out,i)=><Animated.View key={all[i]} style={{position:'absolute',width:size*finger,height:size*tip,left:size*(1-finger)/2,top:size*(1-tip)/2,borderRadius:size*tip/2,backgroundColor:tint,transform:[{rotate:`${all[i]}deg`},{translateX:out}]}}/>)}
  {lit&&<Animated.View style={{opacity:spill?spill.interpolate({inputRange:[0,1],outputRange:[1,0.35]}):1,position:'absolute',width:size*0.8,height:size*0.8,left:size*0.1,top:size*0.1,borderRadius:size*0.4,backgroundImage:'radial-gradient(circle closest-side at 50% 50%, rgba(216, 205, 199, .7) 0%, rgba(222, 213, 208, .34) 48%, rgba(232, 226, 222, .1) 78%, rgba(238, 234, 231, 0) 100%)'} as never}/>}
 </View>;
}
