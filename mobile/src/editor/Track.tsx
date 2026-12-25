import {forwardRef,memo,useEffect,useImperativeHandle,useMemo,useRef,useState,type ComponentRef} from 'react';
import {Image,PanResponder,Pressable,ScrollView,useWindowDimensions,View} from 'react-native';
import {haptic} from '../haptics';
import type {Project} from '../studio/model';
import {captionLines,clock,dragLayer,dragMedia,fileOf,moveClip,place,ticks,total,trimClip,type Clip,type Edit} from '../studio/timeline';
import {Icon,Press,Text} from '../ui';
import {black,dim,ground,ink,light,raised,tile,tint,type Playhead} from './kit';
import {effectName} from './Panels';
export type Kind='clip'|'words'|'sounds'|'effects'|'overlays'|'captions';
export type Pick={kind:Kind;id:string}|null;
export type Strip={t:number;uri:string}[];
export type TrackHandle={go:(time:number)=>void};
export const strip=56;
const thumb=44,bar=28,gap=5,grip=18,square=58;
type Bar={kind:Exclude<Kind,'clip'>;id:string;start:number;end:number;label:string;icon:import('./kit').Glyph;wave?:number[]};
/** Bars that would sit on top of each other go on lines of their own. */
function lanes(bars:Bar[]){const rows:Bar[][]=[];for(const b of [...bars].sort((a,z)=>a.start-z.start)){const row=rows.find(r=>r.at(-1)!.end<=b.start+0.001);if(row)row.push(b);else rows.push([b]);}return rows;}
/** Pictures from the clip along its length. Only what is near the screen is drawn. */
const Frames=memo(function Frames({clip,pictures,width,left,from,to,pps}:{clip:Clip;pictures?:Strip;width:number;left:number;from:number;to:number;pps:number}){
 const count=Math.ceil(width/thumb),a=Math.max(0,Math.floor((from-left)/thumb)),b=Math.min(count,Math.ceil((to-left)/thumb));
 if(!pictures?.length)return null;
 const every=pictures.length>1?pictures[1]!.t-pictures[0]!.t:1;
 return <>{Array.from({length:Math.max(0,b-a)},(_,k)=>{const i=a+k,t=clip.start+(i+0.5)*thumb/pps*clip.speed,shot=pictures[Math.min(pictures.length-1,Math.max(0,Math.round(t/every)))]!;
  return <Image key={i} source={{uri:shot.uri}} accessible={false} fadeDuration={0} style={{position:'absolute',left:i*thumb,top:0,width:thumb+0.5,height:strip,transform:clip.flip?[{scaleX:-1}]:undefined}}/>;})}</>;
});
/** One end of whatever is picked. Drags with the finger from the first touch, since the timeline under it is told to stay put. */
function Grip({edge,label,height,left,color,hold,begin,move,end,step}:{edge:'start'|'end';label:string;height:number;left:number;color:string;hold:(on:boolean)=>void;begin:()=>void;move:(dx:number)=>void;end:()=>void;step:(by:number)=>void}){
 const now=useRef({hold,begin,move,end});now.current={hold,begin,move,end};
 const pan=useMemo(()=>{const stop=()=>{now.current.end();now.current.hold(false);};return PanResponder.create({onStartShouldSetPanResponder:()=>true,onStartShouldSetPanResponderCapture:()=>true,onMoveShouldSetPanResponder:()=>true,onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:()=>{now.current.hold(true);now.current.begin();},onPanResponderMove:(_,g)=>now.current.move(g.dx),onPanResponderRelease:stop,onPanResponderTerminate:stop});},[]);
 return <View {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityActions={[{name:'increment'},{name:'decrement'}]} onAccessibilityAction={e=>step(e.nativeEvent.actionName==='increment'?0.1:-0.1)}
  hitSlop={edge==='start'?{left:20,right:6,top:4,bottom:4}:{left:6,right:20,top:4,bottom:4}}
  style={{position:'absolute',left:edge==='start'?left-grip:left,top:0,width:grip,height,backgroundColor:color,alignItems:'center',justifyContent:'center',...(edge==='start'?{borderTopLeftRadius:8,borderBottomLeftRadius:8}:{borderTopRightRadius:8,borderBottomRightRadius:8})}}>
  <Icon name={edge==='start'?'chevron.left':'chevron.right'} fallback="|" size={10} tint={ground}/></View>;
}
export const Track=forwardRef<TrackHandle,{project:Project;edit:Edit;pick:Pick;onPick:(p:Pick)=>void;head:Playhead;strips:Record<string,Strip>;height:number;
 /** The finger is moving the timeline. */ onScrub:(time:number,rest:boolean)=>void;onHold:(on:boolean)=>void;change:(e:Edit,key?:string)=>void;done:()=>void;show:(time:number)=>void;
 onAdd:()=>void;onSound:()=>void;onTransition:(clip:string)=>void;onOpen:(p:NonNullable<Pick>)=>void;adding:boolean}>(function Track({project,edit,pick,onPick,head,strips,height,onScrub,onHold,change,done,show,onAdd,onSound,onTransition,onOpen,adding},ref){
 const {width:screen}=useWindowDimensions(),mid=screen/2,scroll=useRef<ComponentRef<typeof ScrollView>>(null);
 const all=total(edit),spots=useMemo(()=>place(edit),[edit]);
 // To begin with the whole video fits in about two screens, whatever its length.
 const [pps,setPps]=useState(()=>Math.min(90,Math.max(14,screen*1.8/Math.max(4,all)))),scale=useRef(pps);scale.current=pps;
 const [locked,setLocked]=useState(false),[near,setNear]=useState(0),[slip,setSlip]=useState(0),[room,setRoom]=useState(0),[lift,setLift]=useState<{id:string;from:number;x:number;dx:number}|null>(null);
 const mine=useRef(false),base=useRef(edit),now=useRef({edit,change,done,all,show,project,onScrub});now.current={edit,change,done,all,show,project,onScrub};
 const hold=(on:boolean)=>{setLocked(on);onHold(on);};
 useImperativeHandle(ref,()=>({go:time=>{if(!mine.current)scroll.current?.scrollTo({x:time*scale.current,animated:false});}}),[]);
 // Zooming keeps the playhead on the same moment.
 useEffect(()=>{scroll.current?.scrollTo({x:head.time*pps,animated:false});},[pps]);
 const pinch=useRef<{far:number;pps:number}|null>(null);
 const pinching=(t:readonly {pageX:number;pageY:number}[])=>{
  if(t.length<2){if(pinch.current){pinch.current=null;hold(false);}return;}
  const far=Math.hypot(t[0]!.pageX-t[1]!.pageX,t[0]!.pageY-t[1]!.pageY);
  if(!pinch.current){pinch.current={far,pps:scale.current};hold(true);return;}
  setPps(Math.min(320,Math.max(6,pinch.current.pps*far/Math.max(1,pinch.current.far))));
 };
 // Held for a moment, a clip or a bar comes along with the finger.
 const carry=useRef<{kind:Kind;id:string}|null>(null),lifted=useRef(lift);lifted.current=lift;
 const drop=()=>{
  const l=lifted.current,c=carry.current;if(!c)return;carry.current=null;
  if(c.kind==='clip'&&l){const to=l.from+Math.round(l.dx/(square+6));if(to!==l.from){now.current.change(moveClip(now.current.edit,l.id,to));haptic('hit');}setLift(null);}
  now.current.done();hold(false);
 };
 const carrying=useMemo(()=>PanResponder.create({onMoveShouldSetPanResponderCapture:()=>!!carry.current,onPanResponderTerminationRequest:()=>false,
  onPanResponderMove:(_,g)=>{
   const c=carry.current;if(!c)return;
   if(c.kind==='clip'){const was=lifted.current;if(was&&Math.round(was.dx/(square+6))!==Math.round(g.dx/(square+6)))haptic('tick');setLift(l=>l&&{...l,dx:g.dx});return;}
   const by=g.dx/scale.current,{change:put,project:p}=now.current;
   if(c.kind==='sounds'||c.kind==='overlays')put(dragMedia(p,base.current,c.kind,c.id,'all',by),'drag');else if(c.kind!=='captions')put(dragLayer(base.current,c.kind,c.id,'all',by),'drag');
  },onPanResponderRelease:()=>drop(),onPanResponderTerminate:()=>drop()}),[]);
 const take=(kind:Kind,id:string,x=0)=>{
  carry.current={kind,id};base.current=edit;haptic('hit');onPick({kind,id});hold(true);
  if(kind==='clip')setLift({id,from:edit.clips.findIndex(c=>c.id===id),x,dx:0});
 };
 const bars:Bar[]=[
  ...edit.sounds.map(s=>({kind:'sounds' as const,id:s.id,start:s.at,end:Math.min(all,s.at+s.end-s.start),label:s.name,icon:s.kind==='voice'?'mic.fill' as const:'music.note' as const,wave:s.waveform.slice(Math.floor(s.start/s.duration*64),Math.max(1,Math.ceil(s.end/s.duration*64)))})),
 ];
 const others:Bar[]=[
  ...edit.words.map(w=>({kind:'words' as const,id:w.id,start:w.start,end:w.end,label:w.text.replace(/\s+/g,' '),icon:(w.kind==='sticker'?'face.smiling':'textformat') as Bar['icon']})),
  ...edit.overlays.map(o=>({kind:'overlays' as const,id:o.id,start:o.at,end:Math.min(all,o.at+o.end-o.start),label:'on top',icon:'square.on.square' as const})),
  ...edit.effects.map(x=>({kind:'effects' as const,id:x.id,start:x.start,end:x.end,label:effectName(x.kind),icon:'sparkles' as const})),
 ].filter(b=>b.start<all);
 const lines=useMemo(()=>edit.captions.on?captionLines(edit):[],[edit]),said=pick?.kind==='captions';
 const rows=[...(bars.length?lanes(bars.filter(b=>b.start<all)):[]),...lanes(others)];
 // Something new can land in a row further down than there is room for, so what is picked is brought into view.
 const down=useRef<ComponentRef<typeof ScrollView>>(null),row=pick&&pick.kind!=='clip'&&pick.kind!=='captions'?rows.findIndex(r=>r.some(b=>b.kind===pick.kind&&b.id===pick.id)):-1,above=(edit.sounds.length?0:1)+(lines.length?1:0);
 useEffect(()=>{if(row<0)return;const shows=Math.max(1,Math.floor((height-22-strip-7)/(bar+gap)));const t=setTimeout(()=>down.current?.scrollTo({y:Math.max(0,above+row+1-shows)*(bar+gap),animated:false}),60);return()=>clearTimeout(t);},[pick?.id,row,above,height]);
 const wide=Math.max(all*pps,room),from=near-screen,to=near+screen*2,every=ticks(pps);
 const colorOf=(k:Bar['kind'])=>k==='captions'?tint.words:tint[k];
 const drawBar=(b:Bar)=>{
  const on=pick?.kind===b.kind&&pick.id===b.id,left=b.start*pps,w=Math.max(6,(b.end-b.start)*pps-2);
  const pull=(edge:'start'|'end',by:number)=>b.kind==='sounds'||b.kind==='overlays'?dragMedia(project,base.current,b.kind,b.id,edge,by):b.kind==='captions'?base.current:dragLayer(base.current,b.kind,b.id,edge,by);
  const grab={hold,begin:()=>{base.current=edit;setRoom(all*pps);},end:()=>{setRoom(0);done();}};
  return <View key={b.kind+b.id} pointerEvents="box-none" style={{position:'absolute',left:0,right:0,top:0,height:bar,zIndex:on?2:1}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${b.kind==='sounds'?'Sound':b.kind==='words'?'Text':b.kind==='overlays'?'Video on top':'Effect'}: ${b.label}`} accessibilityState={{selected:on}} hitSlop={{top:6,bottom:6}}
    onPress={()=>{haptic('tick');if(on)onOpen({kind:b.kind,id:b.id});else onPick({kind:b.kind,id:b.id});}} delayLongPress={260} onLongPress={()=>take(b.kind,b.id)} onPressOut={()=>{if(carry.current)setTimeout(()=>{if(!moving())drop();},60);}}
    style={{position:'absolute',left,width:w,height:bar,borderRadius:on?0:8,backgroundColor:colorOf(b.kind),borderWidth:on?2:0,borderColor:ink,overflow:'hidden',flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:7}}>
    {b.wave&&<View pointerEvents="none" style={{position:'absolute',left:0,right:0,bottom:0,height:bar,flexDirection:'row',alignItems:'center',opacity:0.22}}>{b.wave.map((v,i)=><View key={i} style={{flex:1,marginHorizontal:0.5,height:Math.max(2,v*bar*0.9),backgroundColor:black}}/>)}</View>}
    <Icon name={b.icon} fallback="" size={12} tint={black}/><Text own={b.kind==='words'} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{flex:1,fontSize:12,fontWeight:'600',color:black}}>{b.label}</Text>
   </Pressable>
   {on&&(['start','end'] as const).map(edge=><Grip key={edge} edge={edge} label={edge==='start'?'Where it starts':'Where it ends'} height={bar} left={edge==='start'?left:left+w} color={ink} {...grab} move={dx=>change(pull(edge,dx/pps),'drag')} step={by=>{base.current=edit;change(pull(edge,by));done();}}/>)}
  </View>;
 };
 const moving=()=>gone.current,gone=useRef(false);
 return <View {...carrying.panHandlers} onTouchStart={()=>{gone.current=false;}} onTouchMove={e=>{gone.current=true;pinching(e.nativeEvent.touches);}} onTouchEnd={e=>pinching(e.nativeEvent.touches)} onTouchCancel={()=>pinching([])} style={{height,overflow:'hidden'}}>
  <ScrollView ref={scroll} horizontal scrollEnabled={!locked&&!lift} showsHorizontalScrollIndicator={false} scrollEventThrottle={16} bounces decelerationRate="normal" alwaysBounceHorizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:mid}}
   onScrollBeginDrag={()=>{mine.current=true;}}
   onScroll={e=>{const x=e.nativeEvent.contentOffset.x;if(Math.abs(x-near)>screen/2)setNear(x);if(mine.current)onScrub(Math.min(all,Math.max(0,x/pps)),false);}}
   onScrollEndDrag={e=>{if(!e.nativeEvent.velocity||Math.abs(e.nativeEvent.velocity.x)<0.05){mine.current=false;onScrub(head.time,true);}}} onMomentumScrollEnd={()=>{if(!mine.current)return;mine.current=false;onScrub(head.time,true);}}>
   <Pressable accessible={false} onPress={()=>onPick(null)} style={{width:wide,height}}>
    <View pointerEvents="none" accessibilityElementsHidden style={{height:22}}>{Array.from({length:Math.floor(all/every)+1},(_,i)=>i*every).filter(t=>t*pps>from&&t*pps<to).map(t=><Text key={t} maxFontSizeMultiplier={1} style={{position:'absolute',left:t*pps-30,width:60,textAlign:'center',top:2,fontSize:11,color:dim,fontVariant:['tabular-nums']}}>{every<1?`${t}s`:clock(t)}</Text>)}</View>
    <View style={{height:strip,opacity:lift?0:1,transform:[{translateX:slip}]}}>
     {!!edit.clips.length&&<Pressable accessibilityRole="button" accessibilityLabel={edit.clips.every(c=>c.volume===0)?'Turn your video’s sound on':'Turn your video’s sound off'} onPress={()=>{haptic('tick');const off=edit.clips.every(c=>c.volume===0);change({...edit,clips:edit.clips.map(c=>({...c,volume:off?1:0}))});}}
      style={{position:'absolute',left:-58,top:6,width:44,height:44,alignItems:'center',justifyContent:'center'}}><Icon name={edit.clips.every(c=>c.volume===0)?'speaker.slash.fill':'speaker.wave.2.fill'} fallback="" size={19} tint={ink}/></Pressable>}
     {spots.map(({clip,at,length},i)=>{
      const on=pick?.kind==='clip'&&pick.id===clip.id,left=at*pps,w=length*pps,seen=left+w>from&&left<to,file=fileOf(project,clip);
      return <View key={clip.id} pointerEvents="box-none" style={{position:'absolute',left:0,right:0,top:0,height:strip,zIndex:on?3:1}}>
       <Pressable accessibilityRole="button" accessibilityLabel={`Clip ${i+1} of ${edit.clips.length}, ${length.toFixed(1)} seconds`} accessibilityState={{selected:on}}
        accessibilityActions={[{name:'left',label:'Move earlier'},{name:'right',label:'Move later'}]} onAccessibilityAction={e=>{const to_=i+(e.nativeEvent.actionName==='left'?-1:1);if(to_>=0&&to_<edit.clips.length)change(moveClip(edit,clip.id,to_));}}
        onPress={()=>{haptic('tick');onPick(on?null:{kind:'clip',id:clip.id});}} delayLongPress={280} onLongPress={e=>{if(edit.clips.length>1)take('clip',clip.id,e.nativeEvent.pageX);}} onPressOut={()=>{if(carry.current)setTimeout(()=>{if(!moving())drop();},60);}}
        style={{position:'absolute',left,width:Math.max(2,w-(i<edit.clips.length-1?2:0)),height:strip,borderRadius:on?0:6,overflow:'hidden',backgroundColor:tile}}>
        {seen&&<Frames clip={clip} pictures={file?strips[file]:undefined} width={w} left={left} from={from} to={to} pps={pps}/>}
        {on&&<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0,borderTopWidth:3,borderBottomWidth:3,borderColor:ink}}/>}
        {(on||clip.speed!==1||clip.reversed)&&w>44&&<View pointerEvents="none" style={{position:'absolute',left:5,top:6,paddingHorizontal:5,paddingVertical:1,borderRadius:5,backgroundColor:'rgba(20,20,18,.72)',flexDirection:'row',gap:4}}><Text numberOfLines={1} maxFontSizeMultiplier={1} style={{fontSize:11,fontWeight:'600',color:light,fontVariant:['tabular-nums']}}>{[on&&(w>96||clip.speed===1)?`${length.toFixed(1)}s`:'',clip.speed!==1?`${clip.speed}x`:'',clip.reversed?'reversed':''].filter(Boolean).join(' · ')}</Text></View>}
       </Pressable>
       {on&&(['start','end'] as const).map(edge=><Grip key={edge} edge={edge} label={edge==='start'?'Where the clip starts':'Where the clip ends'} height={strip} left={edge==='start'?left:left+w} color={ink} hold={hold}
        begin={()=>{base.current=edit;setRoom(all*pps+screen);}}
        move={dx=>{
         const next=trimClip(project,base.current,clip.id,edge,dx/pps),was=base.current.clips[i]!,is=next.clips[i]!;change(next,'drag');
         // The other end stays where it is while this one follows the finger.
         if(edge==='start')setSlip((is.start-was.start)/is.speed*pps);show(edge==='start'?at:Math.max(at,at+(is.end-is.start)/is.speed-0.04));}}
        end={()=>{setSlip(0);setRoom(0);const c=place(now.current.edit)[i];done();if(c){const t=edge==='start'?c.at:Math.max(c.at,c.at+c.length-0.04);onScrub(t,true);scroll.current?.scrollTo({x:t*pps,animated:false});}}}
        step={by=>{change(trimClip(project,edit,clip.id,edge,by));done();}}/>)}
      </View>;})}
     {!pick&&spots.slice(0,-1).map(({clip,at,length})=>length*pps>34&&<Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={clip.transition?`Transition: ${clip.transition.kind}`:'Add a transition here'} onPress={()=>{haptic('tick');onTransition(clip.id);}}
      style={{position:'absolute',zIndex:4,left:(at+length)*pps-23,top:6,width:44,height:44,alignItems:'center',justifyContent:'center'}}><View style={{width:22,height:22,borderRadius:6,backgroundColor:ink,alignItems:'center',justifyContent:'center'}}>{clip.transition?<Icon name="rectangle.righthalf.inset.filled.arrow.right" fallback="" size={13} tint={ground}/>:<View style={{width:2,height:10,borderRadius:1,backgroundColor:ground}}/>}</View></Pressable>)}
    </View>
    <ScrollView ref={down} nestedScrollEnabled scrollEnabled={!locked} showsVerticalScrollIndicator={false} style={{flex:1,marginTop:7,marginLeft:-grip}} contentContainerStyle={{paddingLeft:grip,paddingBottom:8,gap:gap}}>{/* Room on the left, or the handle of a bar that starts at 0 is cut off. */}
     {!!edit.clips.length&&!edit.sounds.length&&<Pressable accessibilityRole="button" accessibilityLabel="Add sound" hitSlop={{top:6,bottom:6}} onPress={()=>{haptic('tick');onSound();}} style={{width:Math.max(120,all*pps),height:bar,borderRadius:8,backgroundColor:tile,flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:9}}><Icon name="music.note" fallback="" size={12} tint={ink}/><Text maxFontSizeMultiplier={1.1} style={{fontSize:12,fontWeight:'500'}}>Add sound</Text></Pressable>}
     {!!lines.length&&<Pressable accessibilityRole="button" accessibilityLabel="Captions" accessibilityState={{selected:said}} hitSlop={{top:4,bottom:4}} onPress={()=>{haptic('tick');if(said)onOpen({kind:'captions',id:'captions'});else onPick({kind:'captions',id:'captions'});}} style={{height:bar,width:all*pps,overflow:'hidden'}}>
      {lines.filter(l=>l.end*pps>from&&l.start*pps<to).map(l=><View key={l.key} style={{position:'absolute',left:l.start*pps,width:Math.max(4,(l.end-l.start)*pps-2),height:bar,borderRadius:7,borderWidth:said?2:0,borderColor:ink,backgroundColor:raised,justifyContent:'center',paddingHorizontal:6}}><Text own maxFontSizeMultiplier={1} numberOfLines={1} style={{fontSize:11,color:ink}}>{l.text}</Text></View>)}</Pressable>}
     {rows.map((row,i)=><View key={i} style={{height:bar}}>{row.map(drawBar)}</View>)}
    </ScrollView>
   </Pressable>
  </ScrollView>
  {lift&&<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:22,height:strip}}>{(()=>{
   const to_=Math.min(edit.clips.length-1,Math.max(0,lift.from+Math.round(lift.dx/(square+6)))),order=moveClip(edit,lift.id,to_).clips;
   return order.map((c,i)=>{const held=c.id===lift.id,x=held?lift.x-square/2+lift.dx:lift.x-square/2+(i-lift.from)*(square+6),f=fileOf(project,c),pics=f?strips[f]:undefined;
    return <View key={c.id} style={{position:'absolute',zIndex:held?2:1,left:x,top:held?-4:0,width:square,height:strip,borderRadius:9,overflow:'hidden',backgroundColor:tile,borderWidth:held?3:0,borderColor:ink}}>{!!pics?.length&&<Image source={{uri:(pics.find(s=>s.t>=c.start)??pics.at(-1)!).uri}} style={{width:'100%',height:'100%'}}/>}</View>;});})()}</View>}
  {!!edit.clips.length&&!lift&&<><View pointerEvents="none" style={{position:'absolute',left:mid-1,top:20,bottom:4,width:2,borderRadius:1,backgroundColor:ink}}/>
   <Press accessibilityRole="button" accessibilityLabel="Add a video" accessibilityState={{busy:adding}} disabled={adding} onPress={()=>{haptic('tick');onAdd();}} hitSlop={4} style={{position:'absolute',right:12,top:22+(strip-38)/2,width:38,height:38,borderRadius:10,backgroundColor:ink,alignItems:'center',justifyContent:'center',opacity:adding?0.5:1}}><Icon name="plus" fallback="+" size={18} tint={ground}/></Press></>}
 </View>;
});
