import {useEffect,useLayoutEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Animated,View,useWindowDimensions,type ScrollView} from 'react-native';
import {useIsFocused,useRouter} from 'expo-router';
import {analytics} from '../analytics';
import {useSession} from '../auth';
import {Backdrop} from '../Backdrop';
import {haptic} from '../haptics';
import {useReducedMotion} from '../motion';
import {whenArrived} from './Arrive';
import {headTo} from './heading';
import {Clock,InPage} from './front';
import {useHeld} from './stay';
import {across,felt,onMove,openPage,pages,setPage,startPages,usePage,type Page} from './pages';
/** The pages, side by side. A swipe drags them along and they settle on the nearest one. The page colour behind them stays still. */
export function Pager({children}:{children:Record<Page,ReactNode>}){
 const {width}=useWindowDimensions(),reduced=useReducedMotion(),page=usePage(),owner=useSession()?.user.id,view=useRef<ComponentRef<typeof ScrollView>>(null),first=useRef(page).current;
 useLayoutEffect(()=>startPages(width),[]);
 // Home opens on its own first. The others are made ready once it has arrived, or straight away if they are asked for.
 const [rest,setRest]=useState(first!=='home');
 useEffect(()=>whenArrived(()=>setRest(true)),[]);
 // The camera page and the editor are only made ready once they have left home.
 const focused=useIsFocused(),held=useHeld(),[tools,setTools]=useState(first!=='home');
 useEffect(()=>{if(page!=='home')setTools(true);},[page]);
 // Sent past the camera, its black page would flash by, so it stays out of sight for that.
 const [past,setPast]=useState(false);
 useEffect(()=>{if(!past)return;const t=setTimeout(()=>setPast(false),700);return()=>clearTimeout(t);},[past]);
 // Sent somewhere: the pages passed on the way there don't count.
 const going=useRef<Page|null>(null),seen=useRef(page);seen.current=page;
 useEffect(()=>onMove((to,animated)=>{const from=pages.indexOf(seen.current),end=pages.indexOf(to),film=pages.indexOf('teleprompter');setPast(animated&&(film-from)*(film-end)<0);setRest(true);if(to!=='home')setTools(true);headTo(to);going.current=to;setPage(to);view.current?.scrollTo({x:pages.indexOf(to)*width,animated:animated&&!reduced});}),[width,reduced]);
 // Home is already counted as the opening screen.
 useEffect(()=>{if(owner&&(page==='profile'||page==='library'))analytics.capture(owner,{event:'mobile_screen_viewed',screen:page==='profile'?'settings':'library'});},[owner,page]);
 const moved=useRef(Animated.event([{nativeEvent:{contentOffset:{x:across}}}],{useNativeDriver:true,listener:(e:{nativeEvent:{contentOffset:{x:number};layoutMeasurement:{width:number}}})=>{
  const {contentOffset,layoutMeasurement}=e.nativeEvent,next=pages[Math.round(contentOffset.x/layoutMeasurement.width)];
  if(going.current){if(next===going.current)going.current=null;return;}
  if(next&&next!==seen.current){if(!felt.current)haptic('tick');setPage(next);}
 }})).current;
 return <View style={{flex:1}}><Backdrop/>{page!=='teleprompter'&&page!=='editor'&&<Clock/>}
  <Animated.ScrollView ref={view} horizontal scrollEnabled={!held} pagingEnabled directionalLockEnabled bounces={false} showsHorizontalScrollIndicator={false} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
   contentOffset={{x:pages.indexOf(first)*width,y:0}} scrollEventThrottle={16} onScrollBeginDrag={()=>{going.current=null;setRest(true);}} onScrollEndDrag={e=>{const x=e.nativeEvent.targetContentOffset?.x,to=x===undefined?undefined:pages[Math.round(x/width)];if(to)headTo(to);}} onScroll={moved} style={{flex:1}}>
   {pages.map(name=><View key={name} accessibilityElementsHidden={name!==page} importantForAccessibility={name===page?'auto':'no-hide-descendants'} style={{width,height:'100%',opacity:name==='teleprompter'&&past?0:1}}><InPage value={name===page&&focused}>{(name==='home'||(name==='teleprompter'||name==='editor'?tools:rest))&&children[name]}</InPage></View>)}
  </Animated.ScrollView>
 </View>;
}
/** What an address like /library opens: the pages, on that one. */
export function PageLink({page,part}:{page:Page;part?:string}){
 const router=useRouter();
 useEffect(()=>{openPage(router,page,part);},[]);
 return <View style={{flex:1}}><Backdrop/></View>;
}
