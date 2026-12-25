import {useEffect,useMemo,useRef,useState,type ComponentRef} from 'react';
import {AccessibilityInfo,Animated,PanResponder,Pressable,View,useWindowDimensions} from 'react-native';
import {FullWindowOverlay} from 'react-native-screens';
import {haptic} from '../haptics';
import {moved,type Kind} from './folder-choice';
import {FolderFace,Rock,folderSize,type Folder} from './Folders';
import {useFront} from './front';
import {Done,Place} from './HomeFolders';
import {useHold} from './stay';
const across=3,between=30;
/** The folders in library, three to a row. Held, they come loose and can be dragged into another order. What each one is stays as it is (owner, 2026-12-24). */
export function LibraryFolders({owner,width,now,look,put,moving}:{owner:string;width:number;now:readonly Kind[];look:(k:Kind)=>Folder;put:(next:Kind[])=>void;/** Whether they are loose, so the page under them stays still. */moving:(on:boolean)=>void}){
 const {w,h}=folderSize(width,across),dx=(width-w)/(across-1),dy=h+between,rows=Math.ceil(now.length/across),all=rows*dy-between,box=useRef<ComponentRef<typeof View>>(null),screen=useWindowDimensions(),front=useFront();
 const [loose,setLoose]=useState(false),[drag,setDrag]=useState<{from:number;to:number}|null>(null),[spot,setSpot]=useState<{x:number;y:number}|null>(null);
 useHold(loose);
 const done=()=>{setLoose(false);setDrag(null);};
 useEffect(()=>{if(!front)done();},[front]);
 useEffect(()=>{moving(loose);return()=>moving(false);},[loose]);
 const hold=()=>{if(loose)return;haptic('hit');setLoose(true);AccessibilityInfo.announceForAccessibility('Moving your folders');
  box.current?.measureInWindow((x,y)=>setSpot({x:((x%screen.width)+screen.width)%screen.width,y}));};
 const x=useRef(new Animated.Value(0)).current,y=useRef(new Animated.Value(0)).current;
 const go=(from:number,to:number)=>{if(from!==to)put(moved(now,from,to));};
 /** The folder under a finger, or none in the space around them. */
 const under=(px:number,py:number)=>{if(!spot)return -1;const cx=px-spot.x,cy=py-spot.y,col=Math.floor(cx/dx),row=Math.floor((cy+16)/dy),i=row*across+col;return cx<0||cy<-16||col>=across||cx-col*dx>w||cy-row*dy>h||i>=now.length?-1:i;};
 const live=useRef({loose,drag,dx,dy,rows,n:now.length,go,under});live.current={loose,drag,dx,dy,rows,n:now.length,go,under};
 const pan=useMemo(()=>{
  const drop=(keep:boolean)=>{const d=live.current.drag;setDrag(null);if(d&&keep){haptic('tap');live.current.go(d.from,d.to);}};
  return PanResponder.create({
   onMoveShouldSetPanResponderCapture:(_,g)=>live.current.loose&&Math.hypot(g.dx,g.dy)>6&&live.current.under(g.moveX-g.dx,g.moveY-g.dy)>=0,onPanResponderTerminationRequest:()=>false,
   onPanResponderGrant:(_,g)=>{const {dx,dy,under}=live.current,from=under(g.x0,g.y0);if(from<0)return;x.setValue(from%across*dx);y.setValue(Math.floor(from/across)*dy);const next={from,to:from};live.current.drag=next;setDrag(next);haptic('tick');},
   onPanResponderMove:(_,g)=>{const d=live.current.drag;if(!d)return;const {dx,dy,rows,n}=live.current,px=d.from%across*dx+g.dx,py=Math.floor(d.from/across)*dy+g.dy;x.setValue(px);y.setValue(py);
    const near=(v:number,most:number)=>Math.max(0,Math.min(most,Math.round(v))),to=Math.min(n-1,near(py/dy,rows-1)*across+near(px/dx,across-1));if(to!==d.to){haptic('tick');const next={from:d.from,to};live.current.drag=next;setDrag(next);}},
   onPanResponderRelease:()=>drop(true),onPanResponderTerminate:()=>drop(false)});
 },[x,y]);
 const order=drag?moved(now,drag.from,drag.to):now;
 return <>
  <View ref={box} collapsable={false} {...pan.panHandlers} style={{width,height:all}}>
   {loose&&<Pressable accessible={false} onPress={done} style={{position:'absolute',inset:0}}/>}
   {now.map((k,i)=>{const f=look(k),at=order.indexOf(k);return <Place key={k} at={at%across*dx} top={Math.floor(at/across)*dy} w={w} h={h} held={drag?.from===i?{x,y}:null}>
    <Rock on={loose} i={i%4}><FolderFace owner={owner} w={w} folder={{...f,open:loose?()=>{}:f.open,hold}} act="Move folders" hint={loose?'Drag to move it':'Hold to move your folders around'} moves={loose?{left:i>0?()=>go(i,i-1):undefined,right:i<now.length-1?()=>go(i,i+1):undefined}:undefined}/></Rock>
   </Place>;})}
  </View>
  {loose&&spot&&<FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}><View pointerEvents="box-none" style={{flex:1}}>
   {/* Anywhere else puts them back. The folders themselves are left uncovered. */}
   {([{top:0,height:Math.max(0,spot.y-22)},{top:spot.y+all+4,bottom:0}] as const).map((s,i)=><Pressable key={i} accessible={false} onPress={done} style={{position:'absolute',left:0,right:0,...s}}/>)}
   <Done press={done}/>
  </View></FullWindowOverlay>}
 </>;
}
