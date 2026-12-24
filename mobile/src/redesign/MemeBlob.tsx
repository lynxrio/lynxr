import {useEffect,useMemo,useRef,useState,type ComponentType,type ReactNode} from 'react';
import {Animated,Easing,Image,View,type ViewProps} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {nativeView} from './native-view';
import {haptic} from '../haptics';
import {useReducedMotion} from '../motion';
import {lift,moodShown,useMood,type Mood} from './Arrive';
import {reach} from './Blob';
import {clip,clips} from '../clips';
import {isEmpty,onEmpty} from './empty';
import {onHead} from './heading';
import type {Page} from './pages';
// The first is the one everyone meets on their first visit. The rest are the "yes!" memes picked for the landing page. Each is the whole
// picture in its own shape.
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
const pageMemes:Record<Page,readonly {name:string;source:number;ms:number}[]>={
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
const nameOf=(at:Showing)=>{if(typeof at==='number')return memes[at]!.name;if(at==='lost'||at==='wait'||at==='offline')return `meme-${at}`;const [page,i]=at.split(':') as [Page,string];return pageMemes[page][Number(i)]!.name;};
// Where the face is, across and down, when it isn't in the middle: the circle he starts from is on it.
const faces:Record<string,readonly [number,number]>={
 'meme-luffy':[0.58,0.45],'meme-elf':[0.47,0.25],'meme-frozen':[0.52,0.38],'meme-minions':[0.52,0.68],'meme-mullet':[0.45,0.5],'meme-offline':[0.55,0.45],'meme-wait':[0.52,0.38],'meme-lost':[0.55,0.35],
 'page-home-kevin':[0.36,0.5],'page-home-ironman':[0.5,0.45],'page-home-homeeee':[0.6,0.35],'page-profile-fallon':[0.52,0.4],'page-profile-whatido':[0.45,0.4],
 'page-library-spongebob':[0.45,0.5],'page-library-snoopy':[0.65,0.5],'page-library-cat':[0.65,0.45],
};
/** The boundary: no meme goes past it, whatever its shape. As shares of how big he is, so it is clear of the words around him on home and inside the bar. */
const most={wide:1.45,tall:1.15};
// He starts as soon as a page is chosen. This is only for a page that changed some other way, and long enough that a slide passing one does not count.
const landed=420;
const hello=2600;
// Children: the shape, then what shows through it. An app build without the native half simply has no memes.
const ShapeMask:ComponentType<ViewProps&{children:ReactNode}>|null=nativeView('ShapeMaskView');
// The landing page's own morph (home.js, THE MORPH), number for number: his circle opens into the meme's own shape in one ease that starts slow,
// runs through the middle and lands softly, while he fades into it over the first 40%, so as they cross it is still almost exactly his circle.
// Going back is the same thing played backwards, half as fast again, from wherever it is.
const open=Easing.bezier(0.45,0,0.2,1),cross=Easing.bezier(0.33,0,0.2,1),backwards=(ease:(t:number)=>number)=>(t:number)=>1-ease(1-t);
const opens=640,closes=430,crossing=0.4;
function useMorph(){
 const v=useRef(null as unknown as Record<'shape'|'fade',Animated.Value>);
 v.current??={shape:new Animated.Value(0),fade:new Animated.Value(0)};
 return v.current;
}
type Morph=ReturnType<typeof useMorph>;
const to=(value:Animated.Value,toValue:number,duration:number,easing:(t:number)=>number,delay=0)=>Animated.timing(value,{toValue,duration,easing,delay,useNativeDriver:true,isInteraction:false});
const become=(m:Morph)=>Animated.parallel([to(m.shape,1,opens,open),to(m.fade,1,opens*crossing,cross)]);
const comeBack=(m:Morph,ms=closes)=>Animated.parallel([to(m.shape,0,ms,backwards(open)),to(m.fade,0,ms*crossing,backwards(cross),ms*(1-crossing))]);
// He never goes from one meme straight into another: his eyes are back for a moment in between, quick as a blink, so the next one still plainly belongs to the tab that was tapped.
const quickly=200,between=270;
const still=(m:Morph)=>{for(const v of [m.shape,m.fade]){v.stopAnimation();v.setValue(0);}};
/** What the guy himself does during it. */
const partsOf=(m:Morph)=>({lift,busy:{current:false},eyes:{opacity:m.fade.interpolate({inputRange:[0,1],outputRange:[1,0]})}});
/** A meme is always him reacting to something: the very first visit, a page being opened, something worth cheering, a slow start, no internet. Never on a timer. `resting` keeps him himself. */
export function useMeme(owner:string|null,resting:boolean,mine=true,page?:Page){
 const reduced=useReducedMotion(),mood=useMood(),[at,setAt]=useState<Showing|null>(null),visit=useRef<((page:Page)=>void)|null>(null),react=useRef<((name:string,ms:number)=>()=>void)|null>(null),found=useRef<(()=>void)|null>(null),searching=useRef(false),on=useRef(page),turns=useRef<Partial<Record<Page,number>>>({}),morph=useMorph(),parts=useMemo(()=>partsOf(morph),[morph]);
 useEffect(()=>{
  if(!owner||!mine||mood||resting||reduced||!ShapeMask)return;
  let active=true,playing=false;const timers:ReturnType<typeof setTimeout>[]=[],later=(f:()=>void,ms:number)=>{if(active)timers.push(setTimeout(f,ms));};
  const run=(a:Animated.CompositeAnimation,done?:()=>void)=>a.start(({finished})=>{if(finished&&active)done?.();});
  let leaving=false;
  const after=(what:Showing,ms:number)=>{timers.splice(0).forEach(clearTimeout);leaving=false;comeBack(morph,quickly).start();later(()=>show(what,ms),between);};
  const show=(what:Showing,ms:number)=>{playing=true;leaving=false;timers.splice(0).forEach(clearTimeout);setAt(what);
   // One frame, so the picture is there before he fades into it.
   parts.busy.current=true;later(()=>run(become(morph)),16);
   later(leave,ms);};
  const leave=()=>{leaving=true;timers.splice(0).forEach(clearTimeout);run(comeBack(morph),()=>{still(morph);parts.busy.current=false;setAt(null);playing=leaving=false;});};
  const forPage=(p:Page)=>{let what:Showing,ms:number;
   if(p==='library'&&lost!==null&&isEmpty()){what='lost';ms=looking;}
   else{const own=pageMemes[p];if(!own.length){if(playing&&!leaving)leave();return;}const i=(turns.current[p]??-1)+1;turns.current[p]=i;what=`${p}:${i%own.length}`;ms=own[i%own.length]!.ms;}
   searching.current=what==='lost';
   if(playing)after(what,ms);else show(what,ms);};
  // Only the latest page counts.
  visit.current=forPage;
  // Something is there after all.
  found.current=()=>{if(active&&playing&&!leaving&&searching.current)leave();};
  // A chosen one, for as long as there is something to read beside him. Gives back a way to end it early.
  react.current=(name,ms)=>{if(!memes.length)return()=>{};searching.current=false;const i=Math.max(0,memes.findIndex(m=>m.name===name));timers.splice(0).forEach(clearTimeout);if(playing)after(i,ms);else show(i,ms);return()=>{if(active&&playing&&!leaving)leave();};};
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
 // All of him goes, shadow too: the meme is another shape, and flat.
 const under=useMemo(()=>morph.fade.interpolate({inputRange:[0,1],outputRange:[1,0]}),[morph]);
 // Poked, he does the next one for the page he is on.
 const poke=()=>{if(on.current)visit.current?.(on.current);};
 return {at,morph,parts,react,under,poke};
}
/**
 * What he becomes, on the very spot he stands on: a circle of the meme just as big as he is, opening into all of it. Put its bottom right on
 * the corner of the screen. `guy` is where his middle is.
 */
export function MemeBlob({at,morph,size,guy}:{at:Showing|null;morph:Morph;size:number;guy:{right:number;bottom:number}}){
 const ball=size*reach*2,box={width:ball*most.wide,height:ball*most.tall},name=at===null?null:nameOf(at);
 const seen=useMemo(()=>{
  const source=name===null?null:clip(name);
  if(name===null||source===null)return null;
  const own=Image.resolveAssetSource(source);
  if(!own?.width||!own.height)return null;
  const fit=Math.min(box.width/own.width,box.height/own.height),width=own.width*fit,height=own.height*fit;
  // Close enough to fill the circle, with the face in it, then back until all of it shows.
  const near=Math.max(ball/width,ball/height),[x,y]=faces[name]??[0.5,0.5],aside=(at:number,side:number)=>{const spare=Math.max(0,(side*near-ball)/2);return Math.max(-spare,Math.min(spare,(0.5-at)*side*near));};
  const go=(a:number,b:number)=>morph.shape.interpolate({inputRange:[0,1],outputRange:[a,b]});
  return {source,width,height,
   frame:{borderRadius:go(ball/2,0),transform:[{scaleX:go(1,width/ball)},{scaleY:go(1,height/ball)}]},
   picture:{transform:[{translateX:go(aside(x,width),0)},{translateY:go(aside(y,height),0)},{scale:go(near,1)}]}};
 },[name,ball,box.width,box.height,morph]);
 if(!seen||!ShapeMask)return null;
 return <Animated.View accessible={false} style={{position:'absolute',right:guy.right-box.width/2,bottom:guy.bottom-box.height/2,...box,opacity:morph.fade}}>
  <ShapeMask style={box}>
   <View collapsable={false} style={{position:'absolute',...box}}>
    <Animated.View style={[{position:'absolute',left:(box.width-ball)/2,top:(box.height-ball)/2,width:ball,height:ball,backgroundColor:'#141414'},seen.frame]}/>
   </View>
   <View collapsable={false} style={{position:'absolute',...box}}>
    <Animated.View style={[{position:'absolute',left:(box.width-seen.width)/2,top:(box.height-seen.height)/2,width:seen.width,height:seen.height},seen.picture]}><Image key={name} source={seen.source} accessible={false} resizeMode="cover" style={{width:seen.width,height:seen.height}}/></Animated.View>
   </View>
  </ShapeMask>
 </Animated.View>;
}
