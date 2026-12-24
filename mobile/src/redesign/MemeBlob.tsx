import {useEffect,useMemo,useRef,useState,type ComponentType,type ReactNode} from 'react';
import {Animated,Easing,Image,View,type ViewProps} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {nativeView} from './native-view';
import {haptic} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {floating} from '../preview/LynxrGuy';
import {desktop} from '../theme';
import {lift,moodShown,useMood,type Mood} from './Arrive';
import {Blob,reach} from './Blob';
import {clip,clips} from '../clips';
import {isEmpty,onEmpty} from './empty';
import {onHead} from './heading';
import {whole} from './look';
import type {Page} from './pages';
// The first is the one everyone meets on their first visit. The rest are the "yes!" memes picked for the landing page. Each is cut to a
// `cut` point square for the corner, with the face where the blob is never too small to show it, for the whole loop.
const cut=122;
const memes=clips([
 ['meme-luffy',3600],
 ['meme-elf',3400],
 ['meme-frozen',4500],
 ['meme-minions',3200],
 ['meme-mullet',3700],
]);
// These two ship in the app because they show exactly when nothing can be fetched.
const moodPictures={wait:clip('meme-wait'),offline:clip('meme-offline')} as const;
// What he turns into when a page is landed on. They take turns, so the same page is not the same joke twice running.
const pageMemes:Record<Page,readonly {source:number;ms:number}[]>={
 home:clips([
  ['page-home-kevin',3700],
  ['page-home-ironman',3200],
  ['page-home-homeeee',2450],
 ]),
 profile:clips([
  ['page-profile-cranston',3000],
  ['page-profile-fallon',3200],
  ['page-profile-whatido',3450],
 ]),
 // Filming and editing, he keeps still and himself.
 teleprompter:[],editor:[],
 library:clips([
  ['page-library-spongebob',3200],
  ['page-library-snoopy',3000],
  ['page-library-cat',3040],
 ]),
};
// Library with nothing in it: he looks around for it, twice, and is himself again before the clip starts a third time.
const lost=clip('meme-lost'),looking=6900;
type Showing=number|'lost'|Mood|`${Page}:${number}`;
const sourceOf=(at:Showing)=>{if(typeof at==='number')return memes[at]!.source;if(at==='lost')return lost!;if(at==='wait'||at==='offline')return moodPictures[at]!;const [page,i]=at.split(':') as [Page,string];return pageMemes[page][Number(i)]!.source;};
// He starts as soon as a page is chosen. This is only for a page that changed some other way, and long enough that a slide passing one does not count.
const landed=420;
const hello=2600;
// Children: the shape, then what shows through it. An app build without the native half simply has no memes.
const ShapeMask:ComponentType<ViewProps&{children:ReactNode}>|null=nativeView('ShapeMaskView');
// The landing page's own numbers (landing.css, .gifball and .geyes): he squishes, stretches into his new shape as plain white, the meme
// comes up through him, and his eyes hang on a beat, widen and go last. On the way back the meme goes first and his eyes return early.
const squash=Easing.bezier(0.3,1.4,0.6,1),stretchOut=Easing.bezier(0.34,1.45,0.64,1),stretchIn=Easing.bezier(0.34,1.3,0.64,1);
function useMorph(){
 const v=useRef(null as unknown as Record<'ball'|'squish'|'stretch'|'photo'|'zoom'|'eyes',Animated.Value>);
 v.current??={ball:new Animated.Value(1),squish:new Animated.Value(0),stretch:new Animated.Value(0),photo:new Animated.Value(0),zoom:new Animated.Value(0),eyes:new Animated.Value(0)};
 return v.current;
}
const white=desktop.bg;
type Morph=ReturnType<typeof useMorph>;
const to=(value:Animated.Value,toValue:number,duration:number,easing=settle,delay=0)=>Animated.timing(value,{toValue,duration,easing,delay,useNativeDriver:true,isInteraction:false});
const become=(m:Morph)=>Animated.parallel([
 to(m.ball,0,110,Easing.linear),
 Animated.sequence([to(m.squish,1,152,squash),to(m.squish,2,114,squash),to(m.squish,3,114,squash)]),
 to(m.stretch,1,550,stretchOut,140),
 to(m.photo,1,250,Easing.ease,320),to(m.zoom,1,450,stretchOut,320),
 to(m.eyes,1,600,Easing.linear),
]);
// The same moves in half the time, for a page: he should be there about when the page is.
const becomeFast=(m:Morph)=>Animated.parallel([
 to(m.ball,0,60,Easing.linear),
 Animated.sequence([to(m.squish,1,80,squash),to(m.squish,2,60,squash),to(m.squish,3,60,squash)]),
 to(m.stretch,1,300,stretchOut,50),
 to(m.photo,1,130,Easing.ease,130),to(m.zoom,1,240,stretchOut,130),
 to(m.eyes,1,300,Easing.linear),
]);
// From one meme straight into another, wherever he is in between: the picture dips to white, changes, and comes back.
const dip=70;
const becomeNext=(m:Morph,leaving:boolean)=>Animated.parallel([
 to(m.ball,0,60,Easing.linear),to(m.squish,3,120,settle),to(m.stretch,1,220,settle),
 Animated.sequence([to(m.photo,0,dip,Easing.linear),to(m.photo,1,130,Easing.ease,30)]),to(m.zoom,1,220,settle),
 // His eyes are gone at 1 and at 2, so he takes the nearer one.
 to(m.eyes,leaving?2:1,100,Easing.linear),
]);
const comeBack=(m:Morph)=>{m.eyes.setValue(2);return Animated.parallel([
 to(m.photo,0,120,Easing.linear),to(m.zoom,0,200),
 to(m.stretch,0,450,stretchIn),
 to(m.eyes,3,500,Easing.linear),
 to(m.ball,1,110,Easing.linear,450),
]);};
// Being the blob already, he never goes from one meme straight into another: the first fades, his eyes are back for a moment, then the next.
// Quick as a blink, so the next one still plainly belongs to the tab that was tapped.
const between=230;
const himself=(m:Morph)=>{to(m.photo,0,80,Easing.linear).start();to(m.zoom,0,120).start();
 // Caught on the way in, his eyes just come back the way they went.
 m.eyes.stopAnimation(v=>{if(v<1){to(m.eyes,0,80,Easing.linear).start();return;}if(v<2)m.eyes.setValue(2);to(m.eyes,3,120,Easing.linear).start();});};
const becomeAgain=(m:Morph)=>Animated.parallel([to(m.ball,0,60,Easing.linear),to(m.squish,3,60,settle),to(m.stretch,1,120,settle),to(m.photo,1,110,Easing.ease,40),to(m.zoom,1,200,stretchOut,40),to(m.eyes,1,170,Easing.linear)]);
const still=(m:Morph)=>{for(const k of ['squish','stretch','photo','zoom','eyes'] as const){m[k].stopAnimation();m[k].setValue(0);}m.ball.stopAnimation();m.ball.setValue(1);};
const squished=(m:Morph)=>[{scaleX:m.squish.interpolate({inputRange:[0,1,2,3],outputRange:[1,1.13,0.95,1]})},{scaleY:m.squish.interpolate({inputRange:[0,1,2,3],outputRange:[1,0.84,1.06,1]})}];
/** What the guy himself does during it. */
const partsOf=(m:Morph)=>({lift,busy:{current:false},body:{opacity:m.ball,transform:squished(m)},eyes:{
 opacity:m.eyes.interpolate({inputRange:[0,0.45,1,2,2.55,3],outputRange:[1,1,0,0,1,1]}),
 transform:[{scale:m.eyes.interpolate({inputRange:[0,0.45,1,2,2.55,3],outputRange:[1,1.12,1.6,1.4,1,1]})}]}});
/** A meme is always him reacting to something: the very first visit, a page being opened, something worth cheering, a slow start, no internet. Never on a timer. `resting` keeps him himself. */
export function useMeme(owner:string|null,resting:boolean,mine=true,page?:Page){
 const reduced=useReducedMotion(),mood=useMood(),[at,setAt]=useState<Showing|null>(null),visit=useRef<((page:Page)=>void)|null>(null),react=useRef<((name:string,ms:number)=>()=>void)|null>(null),found=useRef<(()=>void)|null>(null),searching=useRef(false),on=useRef(page),turns=useRef<Partial<Record<Page,number>>>({}),morph=useMorph(),parts=useMemo(()=>partsOf(morph),[morph]);
 useEffect(()=>{
  if(!owner||!mine||mood||resting||reduced||!ShapeMask)return;
  let active=true,playing=false;const timers:ReturnType<typeof setTimeout>[]=[],later=(f:()=>void,ms:number)=>{if(active)timers.push(setTimeout(f,ms));};
  const run=(a:Animated.CompositeAnimation,done?:()=>void)=>a.start(({finished})=>{if(finished&&active)done?.();});
  let leaving=false;
  const after=(what:Showing,ms:number)=>{timers.splice(0).forEach(clearTimeout);leaving=false;himself(morph);later(()=>{morph.eyes.stopAnimation();morph.eyes.setValue(0);show(what,ms,true,becomeAgain);},between);};
  const show=(what:Showing,ms:number,quick=false,move=quick?becomeFast:become)=>{playing=true;leaving=false;timers.splice(0).forEach(clearTimeout);setAt(what);
   // One frame, so the white shape is there before he fades into it.
   parts.busy.current=true;later(()=>run(move(morph)),quick?16:32);
   later(leave,ms);};
  const leave=()=>{leaving=true;timers.splice(0).forEach(clearTimeout);run(comeBack(morph),()=>{still(morph);parts.busy.current=false;setAt(null);playing=leaving=false;});};
  const forPage=(p:Page)=>{let what:Showing,ms:number;
   if(p==='library'&&lost!==null&&isEmpty()){what='lost';ms=looking;}
   else{const own=pageMemes[p];if(!own.length){if(playing&&!leaving)leave();return;}const i=(turns.current[p]??-1)+1;turns.current[p]=i;what=`${p}:${i%own.length}`;ms=own[i%own.length]!.ms;}
   searching.current=what==='lost';
   if(!playing){show(what,ms,true);return;}
   if(whole){after(what,ms);return;}
   timers.splice(0).forEach(clearTimeout);run(becomeNext(morph,leaving));leaving=false;later(()=>setAt(what),dip);later(leave,ms+dip);};
  // Only the latest page counts.
  visit.current=forPage;
  // Something is there after all.
  found.current=()=>{if(active&&playing&&!leaving&&searching.current)leave();};
  // A chosen one, for as long as there is something to read beside him. Gives back a way to end it early.
  react.current=(name,ms)=>{if(!memes.length)return()=>{};searching.current=false;const i=Math.max(0,memes.findIndex(m=>m.name===name));timers.splice(0).forEach(clearTimeout);if(playing&&whole)after(i,ms);else if(playing){run(becomeNext(morph,leaving));leaving=false;later(()=>setAt(i),dip);later(leave,ms);}else show(i,ms);return()=>{if(active&&playing&&!leaving)leave();};};
  const key=`lynxr.home.hello.${owner}`;
  void AsyncStorage.getItem(key).then(seen=>{
   if(!playing&&!seen&&memes.length)later(()=>{haptic('success');show(0,memes[0]!.ms);void AsyncStorage.setItem(key,'1').catch(()=>{});},hello);
  }).catch(()=>{});
  return()=>{active=false;visit.current=react.current=found.current=null;timers.forEach(clearTimeout);still(morph);parts.busy.current=false;setAt(null);};
 },[owner,mine,mood,resting,reduced,morph,parts]);
 const land=useRef((p:Page)=>{if(on.current===p)return;on.current=p;visit.current?.(p);}).current,follows=!!page;
 useEffect(()=>follows?onHead(land):undefined,[follows,land]);
 // Another tab of library, and it is empty too, or no longer is.
 useEffect(()=>follows?onEmpty(empty=>{if(!empty)found.current?.();else if(on.current==='library'&&lost!==null)visit.current?.('library');}):undefined,[follows]);
 useEffect(()=>{if(!page||on.current===page)return;const t=setTimeout(()=>land(page),landed);return()=>clearTimeout(t);},[page,land]);
 // The mood he is asked for and the one he is in. He always finishes turning back before he turns into anything else.
 const turn=useRef({want:null as Mood|null,is:null as Mood|null,moving:false,since:0,step:()=>{}}).current;
 turn.want=mood&&moodPictures[mood]!==null?mood:null;
 useEffect(()=>{
  if(!mine||resting||reduced||!ShapeMask)return;
  let active=true,timer:ReturnType<typeof setTimeout>|undefined;
  turn.step=()=>{
   if(!active||turn.moving||turn.is===turn.want)return;
   if(!turn.is){
    const next=turn.want!;turn.is=next;turn.moving=true;turn.since=Date.now();parts.busy.current=true;moodShown(true);still(morph);setAt(next);
    timer=setTimeout(()=>become(morph).start(({finished})=>{if(finished&&active){turn.moving=false;turn.step();}}),32);return;
   }
   // Long enough to be read, never a flash.
   turn.moving=true;
   timer=setTimeout(()=>comeBack(morph).start(({finished})=>{if(!finished||!active)return;still(morph);parts.busy.current=false;setAt(null);turn.is=null;turn.moving=false;moodShown(false);turn.step();}),Math.max(0,turn.since+1500-Date.now()));
  };
  turn.step();
  return()=>{active=false;clearTimeout(timer);turn.step=()=>{};if(turn.is){still(morph);parts.busy.current=false;setAt(null);turn.is=null;moodShown(false);}turn.moving=false;};
 },[mine,resting,reduced,morph,parts,turn]);
 useEffect(()=>{turn.step();},[mood,turn]);
 // The pink draws in a little under the meme, so none of it shows around the edge.
 const under=useMemo(()=>whole?morph.photo.interpolate({inputRange:[0,0.6,1],outputRange:[1,1,0.985]}):morph.stretch.interpolate({inputRange:[0,0.7,1],outputRange:[1,1,0.92],extrapolate:'clamp'}),[morph]);
 // Poked, he does the next one for the page he is on.
 const poke=()=>{if(on.current)visit.current?.(on.current);};
 return {at,morph,parts,react,under,poke};
}
/**
 * The shape he becomes: from his own circle to the blob's moving outline, or, when he is the blob, the meme coming up right through him. Put its bottom right on the corner of the screen.
 * `guy` is his size and where he stands. The timings above know nothing about the shape, so a different one only changes the mask here.
 */
export function MemeBlob({at,morph,size,guy,out}:{at:Showing|null;morph:Morph;size:number;guy:{size:number;right:number;bottom:number};/** 0 in the corner, 1 out in the middle of a page, where all of him shows. */out?:Animated.AnimatedInterpolation<number>}){
 if(at===null||!ShapeMask)return null;
 // Room for the edge at its loosest, and for the stretch to overshoot.
 const past=out?Math.ceil(size*0.5-Math.min(guy.right,guy.bottom)):0,box=Math.ceil(guy.right+size*0.5)+past,x=box-past-guy.right,y=box-past-guy.bottom,small=guy.size/(size*reach*2);
 // In the corner the picture ends where the screen does. Out of it, it runs to his own far edge, closer up, so the face is still in the middle.
 const edge=(inset:number)=>size*reach-inset+3,far=(inset:number)=>out?out.interpolate({inputRange:[0,1],outputRange:[0,edge(inset)]}):0;
 return <View accessible={false} style={{width:box,height:box,marginRight:-past,marginBottom:-past}}>
  <ShapeMask style={{width:box,height:box}}>
   <View collapsable={false} style={{position:'absolute',width:box,height:box}}>
    {whole?<View style={{position:'absolute',left:x-size/2,top:y-size/2}}><Blob size={size} tint={white} lit={false}/></View>:
    // Squished about his own middle, then out to the blob while the edge comes loose.
    <Animated.View style={{position:'absolute',left:x-guy.size/2,top:y-guy.size/2,width:guy.size,height:guy.size,transform:[{translateY:Animated.multiply(floating(lift,guy.size),morph.stretch.interpolate({inputRange:[0,1],outputRange:[1,0]}))},...squished(morph)]}}>
     <View style={{position:'absolute',width:guy.size,height:guy.size,borderRadius:guy.size/2,backgroundColor:white}}/>
     <Animated.View style={{position:'absolute',width:size,height:size,left:(guy.size-size)/2,top:(guy.size-size)/2,transform:[{scale:morph.stretch.interpolate({inputRange:[0,1],outputRange:[small,1]})}]}}>
      <Blob size={size} loose={morph.stretch} tint={white} lit={false}/>
     </Animated.View>
    </Animated.View>}
   </View>
   <View collapsable={false} style={{position:'absolute',width:box,height:box,backgroundColor:whole?undefined:white}}>
    {/* From the corner of the screen, so no gap opens beside it. */}
    <Animated.View style={{position:'absolute',right:past,bottom:past,transformOrigin:'right bottom',opacity:morph.photo,transform:[{translateX:far(guy.right)},{translateY:far(guy.bottom)},{scale:out?out.interpolate({inputRange:[0,1],outputRange:[1,1.4]}):1},{scale:morph.zoom.interpolate({inputRange:[0,1],outputRange:[0.9,1]})}]}}><Image key={String(at)} source={sourceOf(at)} accessible={false} resizeMode="cover" style={{width:cut,height:cut}}/></Animated.View>
   </View>
  </ShapeMask>
 </View>;
}
