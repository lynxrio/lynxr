import {useEffect,useMemo,useRef,useState} from 'react';
import {Animated,Keyboard,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {randomUUID} from 'expo-crypto';
import {useRouter} from 'expo-router';
import {canRecordScript} from '../../../shared/product';
import {entries,scriptTitle,type Adaptation} from '../contracts';
import {useLibrary} from '../library';
import {settle,useReducedMotion} from '../motion';
import {about,useOwnWords} from '../redesign/OwnScript';
import {PasteButton} from '../redesign/PasteButton';
import {room,useKeyboard,useNoBar} from '../redesign/stay';
import {scriptDisplay} from '../script-display';
import {desktop} from '../theme';
import {Button,ErrorText,Field,NavigationRow,Text,styles} from '../ui';
import {creatorContext} from './intelligence';
import type {Project} from './model';
import {openRecordingProject} from './open-project';
import {longest,ownLines,ownProject,readable} from './own-script';
import {noVideo} from '../pasted';
import {whatPasted} from '../pasted-text';
import {studioService} from './service';
const edge=16;
/** Over the camera: the script page, small, growing out of the button that opened it. The camera, the record button and the bar stay in view around it, and a tap on any of the camera puts it away. */
export function WordsSheet({owner,now:current,use,none,close}:{owner:string;/** The script in the camera, if there is one. */now:string|null;use:(p:Project)=>Promise<void>;/** Back to filming without words. */none:()=>Promise<void>;close:()=>void}){
 const {data}=useLibrary(),router=useRouter(),api=useMemo(()=>studioService(owner),[owner]),words=useOwnWords(owner,true),{text,typed,several,wrong,ready,seconds}=words;
 const [projects,setProjects]=useState<Project[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),lock=useRef(false),alive=useRef(true);
 const {width,height}=useWindowDimensions(),inset=useSafeAreaInsets(),keys=useKeyboard(),reduced=useReducedMotion(),out=useRef(new Animated.Value(0)).current,going=useRef(false);
 useNoBar(keys>0);
 useEffect(()=>{Animated.timing(out,{toValue:1,duration:reduced?0:300,easing:settle,useNativeDriver:true}).start();},[out]);
 useEffect(()=>{alive.current=true;void api.list().then(all=>{if(alive.current)setProjects(all.filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));}).catch(()=>{if(alive.current)setError('Your saved scripts didn’t load. You can still paste one.');});return()=>{alive.current=false;};},[api]);
 const away=()=>{if(going.current)return;going.current=true;Keyboard.dismiss();Animated.timing(out,{toValue:0,duration:reduced?0:180,easing:settle,useNativeDriver:true}).start(()=>{if(alive.current)close();});};
 const dismiss=()=>{if(!lock.current)away();};
 async function go(run:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{await run();if(alive.current)away();}catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t open. Try again.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const change=(next:string)=>{words.change(next);setError(null);};
 const write=(url:string)=>router.push({pathname:'/create',params:{url}});
 const batch=(all:string)=>router.push({pathname:'/inbox',params:{paste:all}});
 const take=(got:string)=>{const is=whatPasted(got);if(is.kind==='video'){write(is.url);return true;}if(is.kind==='videos'){batch(got);return true;}if(is.kind!=='words'||!ownLines(got).length)return false;change(got);return true;};
 const read=()=>go(async()=>{
  words.saving.current=true;
  try{const at=new Date().toISOString(),p=ownProject(owner,text,randomUUID,at);if(data)p.creatorContext=creatorContext(data,null,at);await use(await api.save(p,true));await words.done();}
  finally{words.saving.current=false;}
 });
 const pick=(job:Adaptation,title:string)=>go(async()=>{const at=new Date().toISOString();await use(await openRecordingProject({owner,job,title,api,context:data?creatorContext(data,job.brandId,at):undefined,isCurrent:()=>alive.current,id:randomUUID,now:at}));});
 const mine=projects.filter(p=>readable(p)&&p.id!==current),used=new Set(projects.map(p=>p.script.id)),jobs=data?entries(data).filter(j=>canRecordScript(j)&&!used.has(j.recordingVersion==='original'?'original:'+j.id:j.id)):[];
 // It starts where the button is: "add a script" under the top row, or "change" under the words.
 const top=inset.top+66,wide=width-edge*2,from=current?[wide-44,height*0.42+14]:[wide/2,22],most=keys?height-keys-top-10:Math.min(height*0.52,height-top-inset.bottom-room(inset.bottom)-10);
 // Made once: made again on a redraw, such as when the keyboard comes up, it would start over and the card would vanish.
 const grow=useMemo(()=>({transformOrigin:[from[0]!,from[1]!,0],opacity:out.interpolate({inputRange:[0,0.35],outputRange:[0,1],extrapolate:'clamp'}),transform:[{scale:out.interpolate({inputRange:[0,1],outputRange:[reduced?1:0.28,1]})}]}),[out,reduced,from[0],from[1]]);
 return <View accessibilityViewIsModal onAccessibilityEscape={dismiss} style={{position:'absolute',inset:0}}>
  <Animated.View style={{position:'absolute',inset:0,opacity:out}}><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={dismiss} style={{flex:1,backgroundColor:'rgba(20, 20, 18, .28)'}}/></Animated.View>
  <Animated.View pointerEvents="box-none" style={[{position:'absolute',top,left:edge,width:wide},grow]}><View style={{maxHeight:most,borderRadius:30,backgroundColor:desktop.bg,boxShadow:'0px 18px 50px rgba(20, 20, 18, .35)'}}>
   <ScrollView style={{flexGrow:0,flexShrink:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:12}}>
    {!text&&<PasteButton take={take} disabled={busy} said="A video link or your own script" missed="There’s no tiktok or instagram video, or script, in what you copied."/>}
    <Field multiline scrollEnabled={false} editable={!busy} accessibilityLabel="Your script" placeholder="a video link or your own script" value={text} onChangeText={change} style={{fontSize:20,lineHeight:28,minHeight:120,textAlignVertical:'top'}}/>
    <ErrorText message={error??(wrong?noVideo:null)}/>
    {!text&&!keys&&(mine.length>0||jobs.length>0)&&<View>
     {mine.map(p=><NavigationRow key={p.id} own label={scriptDisplay(p.script.snapshot,p.script.title).title} icon="text.alignleft" drawn="script" disabled={busy} onPress={()=>void go(()=>use(p))}/>)}
     {jobs.map(j=>{const {title}=scriptDisplay(j,scriptTitle(j,data!));return <NavigationRow key={j.id} own label={title} detail="Written by lynxr" icon="text.quote" drawn="script" disabled={busy} onPress={()=>void pick(j,title)}/>;})}
    </View>}
    {!!current&&!text&&<Button quiet label="Film without a script" disabled={busy} onPress={()=>void go(none)}/>}
   </ScrollView>
   {typed||several?<View style={{padding:16,paddingTop:0}}><Button label={several?'Look at these videos':'Write my version'} onPress={()=>{const all=text;change('');if(typed)write(typed);else batch(all);}}/></View>:ready&&<View style={{padding:16,paddingTop:0,gap:8}}>
    {!keys&&<Text style={[styles.dim,{textAlign:'center'}]}>{seconds>longest?'That’s over 10 minutes, the most you can film in one go.':about(seconds)}</Text>}
    <Button label="Read it" busy={busy} disabled={busy} onPress={()=>void read()}/>
   </View>}
  </View></Animated.View>
 </View>;
}
