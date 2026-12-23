import {useEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Animated,View,useWindowDimensions,type ScrollView} from 'react-native';
import {useRouter} from 'expo-router';
import {analytics} from '../analytics';
import {useSession} from '../auth';
import {Backdrop} from '../Backdrop';
import {haptic} from '../haptics';
import {useReducedMotion} from '../motion';
import {whenArrived} from './Arrive';
import {headTo} from './heading';
import {across,felt,onMove,openPage,pages,setPage,usePage,type Page} from './pages';
/** The three pages, side by side. A swipe drags them along and they settle on the nearest one. The page colour behind them stays still. */
export function Pager({children}:{children:Record<Page,ReactNode>}){
 const {width}=useWindowDimensions(),reduced=useReducedMotion(),page=usePage(),owner=useSession()?.user.id,view=useRef<ComponentRef<typeof ScrollView>>(null),first=useRef(page).current;
 // Home opens on its own first. The other two are made ready once it has arrived, or straight away if they are asked for.
 const [rest,setRest]=useState(first!=='home');
 useEffect(()=>whenArrived(()=>setRest(true)),[]);
 useEffect(()=>onMove((to,animated)=>{setRest(true);headTo(to);view.current?.scrollTo({x:pages.indexOf(to)*width,animated:animated&&!reduced});}),[width,reduced]);
 // Home is already counted as the opening screen.
 useEffect(()=>{if(owner&&page!=='home')analytics.capture(owner,{event:'mobile_screen_viewed',screen:page==='profile'?'settings':'library'});},[owner,page]);
 const seen=useRef(page);seen.current=page;
 const moved=useRef(Animated.event([{nativeEvent:{contentOffset:{x:across}}}],{useNativeDriver:true,listener:(e:{nativeEvent:{contentOffset:{x:number};layoutMeasurement:{width:number}}})=>{
  const {contentOffset,layoutMeasurement}=e.nativeEvent,next=pages[Math.round(contentOffset.x/layoutMeasurement.width)];
  if(next&&next!==seen.current){if(!felt.current)haptic('tick');setPage(next);}
 }})).current;
 return <View style={{flex:1}}><Backdrop/>
  <Animated.ScrollView ref={view} horizontal pagingEnabled directionalLockEnabled bounces showsHorizontalScrollIndicator={false} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
   contentOffset={{x:pages.indexOf(first)*width,y:0}} scrollEventThrottle={16} onScrollBeginDrag={()=>setRest(true)} onScrollEndDrag={e=>{const x=e.nativeEvent.targetContentOffset?.x,to=x===undefined?undefined:pages[Math.round(x/width)];if(to)headTo(to);}} onScroll={moved} style={{flex:1}}>
   {pages.map(name=><View key={name} accessibilityElementsHidden={name!==page} importantForAccessibility={name===page?'auto':'no-hide-descendants'} style={{width,height:'100%'}}>{(name==='home'||rest)&&children[name]}</View>)}
  </Animated.ScrollView>
 </View>;
}
/** What an address like /library opens: the three pages, on that one. */
export function PageLink({page,part}:{page:Page;part?:string}){
 const router=useRouter();
 useEffect(()=>{openPage(router,page,part);},[]);
 return <View style={{flex:1}}><Backdrop/></View>;
}
