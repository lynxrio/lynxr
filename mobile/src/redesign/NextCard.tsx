import {Pressable,View,useWindowDimensions} from 'react-native';
import {useRouter} from 'expo-router';
import type {Next} from '../home-model';
import {scriptDisplay} from '../script-display';
import {selected} from '../studio/model';
import {useFilm} from '../studio/RecordScriptButton';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {ErrorText,Icon,Text,styles} from '../ui';
/** The one thing to do next, and the button that does it. `title` is what the script is called when it has not been filmed. */
export function NextCard({owner,next,title}:{owner:string;next:Next;title:string}){
 const router=useRouter(),{film,busy,error}=useFilm(),short=useWindowDimensions().height<700;
 const first=next.kind==='new'&&next.first;
 const p='project' in next?next.project:null,shot=p?.shots.find(s=>selected(p,s)),take=p&&(shot?selected(p,shot):p.takes.find(t=>t.state==='ready'));
 const name=p?scriptDisplay(p.script.snapshot,p.script.title).title:next.kind==='script'?title:next.kind==='writing'?'writing your script':first?'your first script':'a new script';
 const [kicker,label,icon,go]=next.kind==='edit'?['pick up where you left off','keep editing','scissors',()=>router.push({pathname:'/studio/[project]',params:{project:next.project.id,edit:'1'}})] as const
  :next.kind==='post'?['ready to post','post it','paperplane.fill',()=>router.push({pathname:'/studio/[project]',params:{project:next.project.id,from:'home'}})] as const
  :next.kind==='film'?['ready to film','film it','video.fill',()=>router.push({pathname:'/studio/[project]',params:{project:next.project.id,film:'1'}})] as const
  :next.kind==='script'?['next up','film it','video.fill',()=>film(next.job,title)] as const
  :next.kind==='writing'?['lynxr is on it','see it','text.alignleft',()=>router.push({pathname:'/scripts/[id]',params:{id:next.job.id}})] as const
  :[first?'start here':'what’s next','write it','pencil',()=>router.push('/script')] as const;
 const tall=short?96:126;
 return <View style={{borderRadius:32,padding:short?12:16,flexDirection:'row',gap:16,alignItems:'center',backgroundColor:desktop.surface,boxShadow:desktop.shadowCard}}>
  <Pressable accessible={false} disabled={busy} onPress={go} style={{width:tall*0.72,height:tall,borderRadius:20,overflow:'hidden',backgroundColor:desktop.surface2,alignItems:'center',justifyContent:'center'}}>
   {p&&take?<TakeCover fill owner={owner} project={p.id} file={take.file} start={shot?.trimStart}/>:<Icon name={next.kind==='new'?'pencil.line':next.kind==='script'||next.kind==='writing'?'text.alignleft':'video'} fallback="✎" size={26} tint={desktop.muted}/>}
  </Pressable>
  <View style={{flex:1,gap:short?8:12}}>
   <View style={{gap:2}}><Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.dim}>{kicker}</Text>
   <Text own={next.kind!=='new'&&next.kind!=='writing'} maxFontSizeMultiplier={1.3} numberOfLines={short?1:2} style={[styles.h2,{fontSize:20,lineHeight:25}]}>{name}</Text></View>
   <View style={{alignSelf:'flex-start'}}><Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${name}`} accessibilityState={{disabled:busy,busy}} disabled={busy} onPress={go} style={({pressed})=>({minHeight:44,borderRadius:22,paddingHorizontal:19,flexDirection:'row',alignItems:'center',gap:9,backgroundColor:busy?desktop.disabled:desktop.action,transform:[{scale:pressed?0.96:1}]})}>
     <Icon name={icon} fallback="›" size={16} tint={busy?desktop.onDisabled:desktop.onAction}/>
     <Text maxFontSizeMultiplier={1.3} style={{fontSize:16,fontWeight:'700',color:busy?desktop.onDisabled:desktop.onAction}}>{busy?'opening…':label}</Text>
    </Pressable></View>
   <ErrorText message={error}/>
  </View>
 </View>;
}
