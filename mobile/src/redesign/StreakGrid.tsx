import {Pressable,View} from 'react-native';
import {useRouter} from 'expo-router';
import type {HomeVideo} from '../home-model';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {Icon,Press,Text,color,styles} from '../ui';
const names=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
export const compact=(n:number)=>n<1000?String(n):n<1e6?`${(n/1000).toFixed(n<1e4?1:0).replace(/\.0$/,'')}k`:`${(n/1e6).toFixed(1).replace(/\.0$/,'')}m`;
const day=(at:string)=>new Date(at).toLocaleDateString('en-US',{month:'short',day:'numeric'});
export const tint={tiktok:'#dfeeff',instagram:'#fcdfea'} as const;
/** The week as flames, joined to the videos that lit them. */
export function StreakGrid({owner,verb,marks,count,target,weeks,videos,open,note}:{owner:string;verb:'posted'|'filmed';marks:{days:boolean[];today:number}|null;count:number|null;target:number|null;weeks:number|null;videos:HomeVideo[];open:(v:HomeVideo)=>void;note?:string|null}){
 const router=useRouter(),cells=Array.from({length:8},(_,i)=>videos[i]??null),lit=marks?.days.flatMap((on,i)=>on?[names[i]]:[])??[];
 return <View style={[styles.card,{gap:16,paddingHorizontal:16}]}>
  <View style={{flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
   <Text accessibilityRole="header" style={styles.h2}>{weeks?`${weeks}-week streak`:'Streak'}</Text>
   {count!==null&&<Text style={[styles.dim,{fontVariant:['tabular-nums'],color:color.text2}]}>{target?`${count} of ${target} this week`:`${count} this week`}</Text>}
  </View>
  {marks&&<View accessible accessibilityLabel={lit.length?`You ${verb} on ${lit.join(', ')} this week`:`Nothing ${verb} yet this week`} style={{flexDirection:'row'}}>
   {marks.days.map((on,i)=><View key={i} style={{flex:1,alignItems:'center',gap:4}}>
    <View style={{width:36,height:36,borderRadius:18,alignItems:'center',justifyContent:'center',backgroundColor:i===marks.today?desktop.surface2:'transparent'}}>
     {on?<Icon name="flame.fill" fallback="▲" size={27} tint={desktop.ember}/>:<View style={{width:8,height:8,borderRadius:4,backgroundColor:i>marks.today?'rgba(20,20,18,.14)':'rgba(20,20,18,.3)'}}/>}
    </View>
    <Text maxFontSizeMultiplier={1.3} style={{fontSize:13,fontWeight:i===marks.today?'700':'500',color:i===marks.today?color.ink:color.dim}}>{names[i]![0]}</Text>
   </View>)}
  </View>}
  {!!note&&<Text style={styles.dim}>{note}</Text>}
  <View style={{height:1,backgroundColor:color.edge,marginHorizontal:-16}}/>
  <View style={{gap:8}}>{[0,4].map(row=><View key={row} style={{flexDirection:'row',gap:8}}>
   {cells.slice(row,row+4).map((v,i)=>v?<Press key={v.key} accessibilityRole="button" accessibilityLabel={`${v.title||'Your video'}${v.platform?`, ${v.platform}`:''}${v.posted_at?`, ${verb} ${day(v.posted_at)}`:''}${v.views===null?'':`, ${v.views.toLocaleString()} views`}`} onPress={()=>open(v)} style={{flex:1,aspectRatio:0.7,borderRadius:14,overflow:'hidden',backgroundColor:v.platform?tint[v.platform]:desktop.surface2,justifyContent:'flex-end'}}>
     {v.film&&<TakeCover fill owner={owner} project={v.film.project} file={v.film.file} start={v.film.start}/>}
     {/* On footage the label sits on a dark fade so it stays readable. */}
     <View style={{padding:8,paddingTop:22,...(v.film?{backgroundImage:'linear-gradient(to top, rgba(20,20,18,.78), rgba(20,20,18,0))'}:{})}}>
      {v.views!==null&&<Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{fontSize:18,fontWeight:'800',letterSpacing:-0.5,color:v.film?desktop.onCamera:color.ink}}>{compact(v.views)}</Text>}
      {v.posted_at&&<Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={{fontSize:13,fontWeight:'500',color:v.film?desktop.onCamera:color.text2}}>{day(v.posted_at)}</Text>}
     </View>
    </Press>
    :row+i===videos.length?<Pressable key={'add'} accessibilityRole="button" accessibilityLabel="Make your next video" onPress={()=>router.push('/create')} style={({pressed})=>({flex:1,aspectRatio:0.7,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:desktop.surface2,opacity:pressed?0.55:1})}><Icon name="plus" fallback="+" size={20}/></Pressable>
    :<View key={row+i} style={{flex:1,aspectRatio:0.7,borderRadius:14,backgroundColor:desktop.surface2,opacity:0.5}}/>)}
  </View>)}</View>
 </View>;
}
