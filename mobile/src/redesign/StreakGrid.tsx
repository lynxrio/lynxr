import {useEffect,useRef,useState} from 'react';
import {Animated,Pressable,View} from 'react-native';
import {useRouter} from 'expo-router';
import type {HomeVideo} from '../home-model';
import {settle,useReducedMotion} from '../motion';
import {TakeCover} from '../studio/TakeCover';
import {adapt} from '../adapt';
import {desktop} from '../theme';
import {usePage} from './pages';
import {Icon,Press,Text,color,styles} from '../ui';
const names=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
export const compact=(n:number)=>n<1000?String(n):n<1e6?`${(n/1000).toFixed(n<1e4?1:0).replace(/\.0$/,'')}k`:`${(n/1e6).toFixed(1).replace(/\.0$/,'')}m`;
const day=(at:string)=>new Date(at).toLocaleDateString('en-US',{month:'short',day:'numeric'});
export const tint={tiktok:adapt('#dfeeff','#24384c'),instagram:adapt('#fcdfea','#4a2a37')};
/** The week as flames. Pressed, it opens to show the videos that lit them, and whatever is under it on the page moves down to make room. */
export function StreakGrid({owner,verb,marks,count,target,weeks,videos,open,note,start=false,add}:{/** Already open. */start?:boolean;/** Make another one. */add?:()=>void;owner:string;verb:'posted'|'filmed';marks:{days:boolean[];today:number}|null;count:number|null;target:number|null;weeks:number|null;videos:HomeVideo[];open:(v:HomeVideo)=>void;note?:string|null}){
 const router=useRouter(),cells=Array.from({length:8},(_,i)=>videos[i]??null),lit=marks?.days.flatMap((on,i)=>on?[names[i]]:[])??[];
 const reduced=useReducedMotion(),home=usePage()==='home',[wide,setWide]=useState(start),[drawn,setDrawn]=useState(false),[tall,setTall]=useState(0),grow=useRef(new Animated.Value(0)).current;
 // Always small again by the time home is come back to.
 useEffect(()=>{if(!home)setWide(false);},[home]);
 // The videos are only there while there is something of them to see. How tall they are is measured first, then the card opens to it.
 useEffect(()=>{
  if(wide&&!drawn){setDrawn(true);return;}
  if(wide&&!tall)return;
  const a=Animated.timing(grow,{toValue:wide?1:0,duration:reduced||!home?0:wide?420:300,easing:settle,useNativeDriver:false,isInteraction:false});
  a.start(({finished})=>{if(finished&&!wide)setDrawn(false);});return()=>a.stop();
 },[wide,drawn,tall,home,reduced,grow]);
 const title=weeks?`${weeks}-week streak`:'Streak',tally=count===null?null:target?`${count} of ${target} this week`:`${count} this week`;
 return <View style={[styles.card,{gap:0,padding:0,overflow:'visible'}]}>
  <Pressable accessibilityRole="button" accessibilityLabel={[title,tally,marks&&(lit.length?`You ${verb} on ${lit.join(', ')} this week`:`Nothing ${verb} yet this week`)].filter(Boolean).join('. ')} accessibilityHint={wide?'Hides your videos':'Shows your videos'} accessibilityState={{expanded:wide}} onPress={()=>setWide(w=>!w)} style={({pressed})=>({gap:16,padding:16,opacity:pressed?0.6:1})}>
  <View style={{flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
   <Text style={styles.h2}>{title}</Text>
   <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    {tally&&<Text style={[styles.dim,{fontVariant:['tabular-nums'],color:color.text2}]}>{tally}</Text>}
    <Animated.View style={{transform:[{rotate:grow.interpolate({inputRange:[0,1],outputRange:['0deg','180deg']})}]}}><Icon name="chevron.down" fallback="⌄" size={12} tint={color.dim}/></Animated.View>
   </View>
  </View>
  {marks&&<View style={{flexDirection:'row'}}>
   {marks.days.map((on,i)=><View key={i} style={{flex:1,alignItems:'center',gap:4}}>
    <View style={{width:36,height:36,borderRadius:18,alignItems:'center',justifyContent:'center',backgroundColor:i===marks.today?desktop.surface2:'transparent'}}>
     {on?<Icon name="flame.fill" fallback="▲" size={27} tint={desktop.ember}/>:<View style={{width:8,height:8,borderRadius:4,backgroundColor:i>marks.today?adapt('rgba(20,20,18,.14)','rgba(255,253,251,.18)'):adapt('rgba(20,20,18,.3)','rgba(255,253,251,.4)')}}/>}
    </View>
    <Text maxFontSizeMultiplier={1.3} style={{fontSize:13,fontWeight:i===marks.today?'700':'500',color:i===marks.today?color.ink:color.dim}}>{names[i]![0]}</Text>
   </View>)}
  </View>}
  {!!note&&<Text style={styles.dim}>{note}</Text>}
  </Pressable>
  {drawn&&<Animated.View pointerEvents={wide?'auto':'none'} accessibilityElementsHidden={!wide} importantForAccessibility={wide?'auto':'no-hide-descendants'} style={{overflow:'hidden',borderBottomLeftRadius:desktop.cardRadius,borderBottomRightRadius:desktop.cardRadius,height:grow.interpolate({inputRange:[0,1],outputRange:[0,tall]}),opacity:grow.interpolate({inputRange:[0,0.5],outputRange:[0,1],extrapolate:'clamp'})}}>
  <View onLayout={e=>setTall(e.nativeEvent.layout.height)} style={{position:'absolute',left:0,right:0,top:0,paddingBottom:16}}>
  <View style={{height:1,backgroundColor:color.edge}}/>
  <View style={{gap:8,padding:16,paddingBottom:0}}>{[0,4].map(row=><View key={row} style={{flexDirection:'row',gap:8}}>
   {cells.slice(row,row+4).map((v,i)=>v?<Press key={v.key} accessibilityRole="button" accessibilityLabel={`${v.title||'Your video'}${v.platform?`, ${v.platform}`:''}${v.posted_at?`, ${verb} ${day(v.posted_at)}`:''}${v.views===null?'':`, ${v.views.toLocaleString()} views`}`} onPress={()=>open(v)} style={{flex:1,aspectRatio:0.7,borderRadius:14,overflow:'hidden',backgroundColor:v.platform?tint[v.platform]:desktop.surface2,justifyContent:'flex-end'}}>
     {v.film&&<TakeCover fill owner={owner} project={v.film.project} file={v.film.file} start={v.film.start}/>}
     {/* On footage the label sits on a dark fade so it stays readable. */}
     <View style={{padding:8,paddingTop:22,...(v.film?{backgroundImage:'linear-gradient(to top, rgba(20,20,18,.78), rgba(20,20,18,0))'}:{})}}>
      {v.views!==null&&<Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{fontSize:18,fontWeight:'800',letterSpacing:-0.5,color:v.film?desktop.onCamera:color.ink}}>{compact(v.views)}</Text>}
      {v.posted_at&&<Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={{fontSize:13,fontWeight:'500',color:v.film?desktop.onCamera:color.text2}}>{day(v.posted_at)}</Text>}
     </View>
    </Press>
    :row+i===videos.length?<Pressable key={'add'} accessibilityRole="button" accessibilityLabel="Make your next video" onPress={add??(()=>router.push('/create'))} style={({pressed})=>({flex:1,aspectRatio:0.7,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:desktop.surface2,opacity:pressed?0.55:1})}><Icon name="plus" fallback="+" size={20}/></Pressable>
    :<View key={row+i} style={{flex:1,aspectRatio:0.7,borderRadius:14,backgroundColor:desktop.surface2,opacity:0.5}}/>)}
  </View>)}</View>
  </View></Animated.View>}
 </View>;
}
