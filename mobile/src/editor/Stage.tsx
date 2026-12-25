import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {Image,View,type ViewProps} from 'react-native';
import {haptic} from '../haptics';
import {useReducedMotion} from '../motion';
import {nativeView} from '../redesign/native-view';
import {captionLines,clipAt,drawing,setClip,setLayer,type Edit,type Words} from '../studio/timeline';
import type {Project} from '../studio/model';
import type {studioService} from '../studio/service';
import {Icon,Press} from '../ui';
import {black,ink,light,useAt,usePull,type Glyph,type Playhead} from './kit';
import type {Pick} from './Track';
type Seek={seek:(time:number,exact:boolean)=>Promise<void>};
type Props=ViewProps&{ref?:React.Ref<Seek>;ownerId:string;projectId:string;plan:string;playing:boolean;onTime:(e:{nativeEvent:{time:number}})=>void;onEnd:()=>void;onState:(e:{nativeEvent:{state:'loading'|'ready'|'failed';message?:string}})=>void};
let view:ReturnType<typeof nativeView<Props>>|undefined;
/** The video engine, or null in an app build from before it. */
export const engine=()=>view===undefined?(view=nativeView<Props>('StudioPlayerView')):view;
export type StageHandle={seek:(time:number,exact:boolean)=>void};
type Drawn={uri:string;width:number;height:number};
const known=new Map<string,Drawn>();
/** The words as the finished video will have them, drawn by the same code. */
function useDrawn(api:ReturnType<typeof studioService>,spec:ReturnType<typeof drawing>|null){
 const key=spec?.text.trim()?JSON.stringify(spec):'',[got,setGot]=useState<Drawn|null>(known.get(key)??null);
 useEffect(()=>{
  if(!key){setGot(null);return;}const have=known.get(key);if(have){setGot(have);return;}
  // The last drawing stays up until the next one is ready, so typing doesn't flicker.
  let here=true;void api.drawWords(JSON.parse(key)).then(d=>{if(known.size>200)known.clear();known.set(key,d);if(here)setGot(d);}).catch(()=>{});return()=>{here=false;};
 },[key,api]);
 return got;
}
const Corner=({icon,label,at,onPress}:{icon:Glyph;label:string;at:object;onPress?:()=>void})=><Press accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} style={[{position:'absolute',width:24,height:24,borderRadius:12,backgroundColor:light,alignItems:'center',justifyContent:'center'},at]}><Icon name={icon} fallback="" size={11} tint={black}/></Press>;
function Said({w,api,width,height,on,head,edit,change,done,onPick,onOpen,onHold,remove,guide}:{w:Words;api:ReturnType<typeof studioService>;width:number;height:number;on:boolean;head:Playhead;edit:Edit;change:(e:Edit,key?:string)=>void;done:()=>void;onPick:()=>void;onOpen:()=>void;onHold:(on:boolean)=>void;remove:()=>void;guide:(x:boolean,y:boolean)=>void}){
 const drawn=useDrawn(api,drawing(w)),seen=useAt(head,t=>t>=w.start-0.001&&t<w.end),reduced=useReducedMotion(),come=useAt(head,t=>w.in==='none'||reduced?1:Math.round(Math.min(1,Math.max(0,(t-w.start)/Math.min(0.3,(w.end-w.start)/2)))*20)/20);
 const base=useRef(w),snap=useRef({x:false,y:false});
 const pull=usePull(()=>{base.current=w;if(!on)onPick();onHold(true);},p=>{
  let x=base.current.x+p.dx/width,y=base.current.y+p.dy/height,turn=base.current.rotation+p.turn;const mid={x:Math.abs(x-0.5)<0.014,y:Math.abs(y-0.5)<0.01};
  if(mid.x)x=0.5;if(mid.y)y=0.5;if(Math.abs(turn%90)<4)turn=Math.round(turn/90)*90;
  if((mid.x&&!snap.current.x)||(mid.y&&!snap.current.y))haptic('tick');snap.current=mid;guide(mid.x,mid.y);
  change(setLayer(edit,'words',w.id,{x:Math.min(1.1,Math.max(-0.1,x)),y:Math.min(1.05,Math.max(-0.05,y)),scale:Math.min(6,Math.max(0.2,base.current.scale*p.scale)),rotation:turn}),'move');
 },()=>{onHold(false);guide(false,false);done();},()=>{haptic('tick');if(on&&w.kind==='text')onOpen();else onPick();});
 if(!drawn||(!seen&&!on))return null;
 const k=width/1080*w.scale,dw=drawn.width*k,dh=drawn.height*k,start=on&&!seen?1:come;
 return <View {...pull.panHandlers} accessible={!on} accessibilityRole="button" accessibilityLabel={w.kind==='sticker'?`Sticker ${w.text}`:`Text: ${w.text}`} hitSlop={Math.max(0,(44-dh)/2)}
  style={{position:'absolute',left:w.x*width-dw/2,top:w.y*height-dh/2,width:dw,height:dh,zIndex:on?5:3,opacity:seen?1:0.4,transform:[{rotate:`${w.rotation}deg`}]}}>
  <Image source={{uri:drawn.uri}} fadeDuration={0} style={{width:'100%',height:'100%',opacity:w.opacity*(w.in==='pop'?Math.min(1,start*3):start),transform:w.in==='pop'?[{scale:0.5+0.5*(1+2.7*(start-1)**3+1.7*(start-1)**2)}]:w.in==='slide'?[{translateY:(1-start)**3*width*80/1080}]:undefined}}/>
  {on&&<><View pointerEvents="none" style={{position:'absolute',left:-5,right:-5,top:-5,bottom:-5,borderWidth:1.5,borderColor:light,borderRadius:4}}/>
   <Corner icon="xmark" label="Delete it" at={{left:-17,top:-17}} onPress={remove}/>{w.kind==='text'&&<Corner icon="pencil" label="Edit the words" at={{right:-17,top:-17}} onPress={onOpen}/>}</>}
 </View>;
}
function CaptionNow({api,width,height,on,head,edit,change,done,onPick,onHold}:{api:ReturnType<typeof studioService>;width:number;height:number;on:boolean;head:Playhead;edit:Edit;change:(e:Edit,key?:string)=>void;done:()=>void;onPick:()=>void;onHold:(on:boolean)=>void}){
 const lines=captionLines(edit),i=useAt(head,t=>lines.findIndex(l=>t>=l.start-0.001&&t<l.end)),line=lines[i],drawn=useDrawn(api,line?drawing({...edit.captions,text:line.text}):null),base=useRef(edit.captions);
 // The next line is drawn before it is needed.
 useDrawn(api,lines[i+1]?drawing({...edit.captions,text:lines[i+1]!.text}):null);
 const pull=usePull(()=>{base.current=edit.captions;if(!on)onPick();onHold(true);},p=>change({...edit,captions:{...edit.captions,y:Math.min(0.95,Math.max(0.05,base.current.y+p.dy/height)),scale:Math.min(2,Math.max(0.4,base.current.scale*p.scale))}},'move'),()=>{onHold(false);done();},()=>{haptic('tick');onPick();});
 if(!line||!drawn)return null;const k=width/1080*edit.captions.scale,dw=drawn.width*k,dh=drawn.height*k;
 return <View {...pull.panHandlers} accessible accessibilityRole="button" accessibilityLabel={`Caption: ${line.text}`} style={{position:'absolute',left:width/2-dw/2,top:edit.captions.y*height-dh/2,width:dw,height:dh,zIndex:2}}><Image source={{uri:drawn.uri}} fadeDuration={0} style={{width:'100%',height:'100%'}}/>
  {on&&<View pointerEvents="none" style={{position:'absolute',left:-4,right:-4,top:-4,bottom:-4,borderWidth:1.5,borderColor:light,borderRadius:4}}/>}</View>;
}
/** The video, with everything on it where the finished one will have it. What is picked can be moved right here. */
export const Stage=forwardRef<StageHandle,{owner:string;project:Project;edit:Edit;api:ReturnType<typeof studioService>;plan:string;width:number;height:number;playing:boolean;pick:Pick;onPick:(p:Pick)=>void;onOpen:(p:NonNullable<Pick>)=>void;head:Playhead;change:(e:Edit,key?:string)=>void;done:()=>void;onHold:(on:boolean)=>void;onTime:(t:number)=>void;onEnd:()=>void;onProblem:(message:string|null)=>void;remove:(p:NonNullable<Pick>)=>void}>(function Stage({owner,project,edit,api,plan,width,height,playing,pick,onPick,onOpen,head,change,done,onHold,onTime,onEnd,onProblem,remove},ref){
 const Player=engine()!,player=useRef<Seek>(null),[guides,setGuides]=useState({x:false,y:false});
 useImperativeHandle(ref,()=>({seek:(time,exact)=>{void player.current?.seek(time,exact)?.catch?.(()=>{});}}),[]);
 const clip=pick?.kind==='clip'?edit.clips.find(c=>c.id===pick.id):undefined,over=pick?.kind==='overlays'?edit.overlays.find(o=>o.id===pick.id):undefined;
 const here=useAt(head,t=>clip?clipAt(edit,t)?.clip.id===clip.id:!!over&&t>=over.at&&t<over.at+over.end-over.start),base=useRef({x:0,y:0,zoom:1,scale:1,rotation:0});
 const frame=usePull(()=>{base.current=clip?{x:clip.x,y:clip.y,zoom:clip.zoom,scale:1,rotation:0}:over?{...over,zoom:1}:base.current;onHold(true);},p=>{
  const b=base.current,x=b.x+p.dx/width,y=b.y+p.dy/height;
  if(clip)change(setClip(edit,clip.id,{x:Math.min(1,Math.max(-1,x)),y:Math.min(1,Math.max(-1,y)),zoom:Math.min(4,Math.max(1,b.zoom*p.scale))}),'move');
  else if(over)change(setLayer(edit,'overlays',over.id,{x:Math.min(1.1,Math.max(-0.1,x)),y:Math.min(1.1,Math.max(-0.1,y)),scale:Math.min(3,Math.max(0.1,b.scale*p.scale)),rotation:b.rotation+p.turn}),'move');
 },()=>{onHold(false);done();},()=>onPick(null));
 const take=over&&project.takes.find(t=>t.id===over.takeId),fit=take?Math.min(1080/take.width,1920/take.height)*width/1080*over.scale:0;
 return <View style={{width,height,borderRadius:12,overflow:'hidden',backgroundColor:'#0c0c0b'}}>
  <Player ref={player} style={{position:'absolute',left:0,top:0,width,height}} ownerId={owner} projectId={project.id} plan={plan} playing={playing} onTime={e=>onTime(e.nativeEvent.time)} onEnd={onEnd} onState={e=>onProblem(e.nativeEvent.state==='failed'?e.nativeEvent.message??'This won’t play right now. Your video is safe.':null)}/>
  <View {...(clip||over?frame.panHandlers:{})} onStartShouldSetResponder={clip||over?undefined:()=>true} onResponderRelease={clip||over?undefined:()=>onPick(null)} style={{position:'absolute',left:0,top:0,width,height,borderWidth:clip&&here?2:0,borderColor:ink,borderRadius:12}}/>
  {over&&take&&here&&<View pointerEvents="none" style={{position:'absolute',left:over.x*width-take.width*fit/2,top:over.y*height-take.height*fit/2,width:take.width*fit,height:take.height*fit,borderWidth:2,borderColor:light,transform:[{rotate:`${over.rotation}deg`}]}}/>}
  {edit.captions.on&&<CaptionNow {...{api,width,height,head,edit,change,done,onHold}} on={pick?.kind==='captions'} onPick={()=>onPick({kind:'captions',id:'captions'})}/>}
  {edit.words.map(w=><Said key={w.id} {...{w,api,width,height,head,edit,change,done,onHold}} on={pick?.kind==='words'&&pick.id===w.id} onPick={()=>onPick({kind:'words',id:w.id})} onOpen={()=>onOpen({kind:'words',id:w.id})} remove={()=>remove({kind:'words',id:w.id})} guide={(x,y)=>setGuides(g=>g.x===x&&g.y===y?g:{x,y})}/>)}
  {guides.x&&<View pointerEvents="none" style={{position:'absolute',left:width/2-0.5,top:0,width:1,height,backgroundColor:light,opacity:0.7}}/>}
  {guides.y&&<View pointerEvents="none" style={{position:'absolute',top:height/2-0.5,left:0,height:1,width,backgroundColor:light,opacity:0.7}}/>}
 </View>;
});
