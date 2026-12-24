import {useEffect,useState} from 'react';
import {View,AppState} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {useVideoPlayer} from 'expo-video';
import {File,Paths} from 'expo-file-system';
import {importPickedAudio} from './import';
import type {AudioMix,Project} from './model';
import {useFront} from '../redesign/front';
import {studioService} from './service';
import {audioSettings} from './audio';
import {Button,Disclosure,ErrorText,Field,Text,ToggleRow,color,styles} from '../ui';

function AudioPlayback({uri,start,end,volume}:{uri:string;start:number;end:number;volume:number}){
 const player=useVideoPlayer({uri},p=>{p.loop=false;});
 const front=useFront();
 useEffect(()=>{if(!front)player.pause();},[front,player]);
 const [playing,setPlaying]=useState(false),[error,setError]=useState(false),[ready,setReady]=useState(false);
 useEffect(()=>{
  player.volume=volume;player.currentTime=start;player.timeUpdateEventInterval=0.1;
  const progress=player.addListener('timeUpdate',e=>{if(e.currentTime<start-0.1)player.currentTime=start;if(e.currentTime>=end){player.pause();player.currentTime=start;}});
  const state=player.addListener('playingChange',e=>setPlaying(e.isPlaying));
  setReady(player.status==='readyToPlay');
  const status=player.addListener('statusChange',e=>{setError(e.status==='error');setReady(e.status==='readyToPlay');});
  const app=AppState.addEventListener('change',s=>{if(s!=='active')player.pause();});
  return()=>{progress.remove();state.remove();status.remove();app.remove();player.pause();};
 },[player,start,end,volume]);
 return <><Button secondary compact label={!ready&&!error?'Getting it ready':playing?'Pause music':'Play this part'} disabled={!ready||error} onPress={()=>{if(playing)player.pause();else player.play();}}/><ErrorText message={error?'That music won’t play. Your video is safe.':null}/></>;
}
export function AudioEditor({owner,project,disabled,apply,importTrack}:{owner:string;project:Project;disabled:boolean;apply:(mix:AudioMix)=>Promise<void>;importTrack:(uri:string,agreed:boolean)=>Promise<void>}){
 const mix=project.audioMix??{originalVolume:1};
 const [voice,setVoice]=useState('100'),[start,setStart]=useState('0'),[end,setEnd]=useState(''),[volume,setVolume]=useState('50');
 const [agreed,setAgreed]=useState(false),[error,setError]=useState<string|null>(null),[uri,setURI]=useState<string|null>(null);
 const [picking,setPicking]=useState(false);
 useEffect(()=>{setVoice(String(Math.round(mix.originalVolume*100)));setStart(String(mix.track?.trimStart??0));setEnd(String(mix.track?.trimEnd??''));setVolume(String(Math.round((mix.track?.volume??0.5)*100)));setError(null);},[project.revision,owner,project.id]);
 useEffect(()=>{
  let active=true;setURI(null);
  if(project.ownerId===owner&&mix.track)void studioService(owner).uri(project.id,mix.track.file).then(value=>{if(active)setURI(value);}).catch(()=>{if(active)setError('That music file is missing. Pick another one or remove it.');});
  return()=>{active=false;};
 },[owner,project.ownerId,project.id,mix.track?.file]);
 async function choose(){
  if(disabled||picking||!agreed)return;
  setPicking(true);setError(null);
  try{
   const result=await DocumentPicker.getDocumentAsync({type:['audio/*'],copyToCacheDirectory:true,multiple:false});
   if(!result.canceled&&result.assets[0]){
    const imported=await importPickedAudio(result.assets[0].uri,Paths.cache.uri,{saveDraft:async()=>{},importMedia:uri=>importTrack(uri,agreed),removeTemporary:async uri=>{const file=new File(uri);if(file.exists)file.delete();}});
    setAgreed(false);if(imported.cleanupWarning)setError(imported.cleanupWarning);
   }
  }catch(e){setError(e instanceof Error?e.message:'That file didn’t work. Your sound hasn’t changed.');}
  finally{setPicking(false);}
 }
 if(project.ownerId!==owner)return <ErrorText message="You’re signed in to another account. Open the video again."/>;
 return <Disclosure label="Sound" detail={mix.track?'Your voice and your music':'Your voice only'}><View style={{gap:12}}>
  <Text style={styles.dim}>Music starts with the video and ends when the file does. It doesn’t repeat.</Text>
  <Text style={styles.kicker}>Your voice, volume %</Text>
  <Field accessibilityLabel="Original sound volume percent" keyboardType="decimal-pad" value={voice} onChangeText={setVoice} editable={!disabled&&!picking}/>
  {mix.track&&<>
   {project.takes.some(t=>t.speech?.cues.length)&&<><Text style={styles.dim}>You’re talking in this one. Around 15% keeps the music under your voice.</Text><Button secondary label="Set music to 15%" disabled={disabled||picking} onPress={()=>void apply({...mix,originalVolume:1,track:{...mix.track!,volume:.15}}).catch(e=>setError(e.message))}/></>}
   <Text style={styles.kicker}>Music, {mix.track.duration.toFixed(1)} seconds</Text>
   <View accessible accessibilityLabel="Shape of your music" style={{height:56,flexDirection:'row',alignItems:'center',gap:2}}>
    {mix.track.waveform.map((peak,i)=><View key={i} style={{flex:1,height:Math.max(2,peak*52),backgroundColor:color.ink}}/>)}
   </View>
   {uri&&!disabled&&!picking&&<AudioPlayback key={`${owner}:${project.id}:${mix.track.file}`} uri={uri} start={mix.track.trimStart} end={mix.track.trimEnd} volume={mix.track.volume}/>}
   <Text style={styles.kicker}>Start, seconds</Text><Field accessibilityLabel="Audio trim start seconds" keyboardType="decimal-pad" value={start} onChangeText={setStart} editable={!disabled&&!picking}/>
   <Text style={styles.kicker}>End, seconds</Text><Field accessibilityLabel="Audio trim end seconds" keyboardType="decimal-pad" value={end} onChangeText={setEnd} editable={!disabled&&!picking}/>
   <Text style={styles.kicker}>Music volume %</Text><Field accessibilityLabel="Imported audio volume percent" keyboardType="decimal-pad" value={volume} onChangeText={setVolume} editable={!disabled&&!picking}/>
   <Text style={styles.dim}>Save, then watch the finished video to hear it all together.</Text>
  </>}
  <ErrorText message={error}/>
  <Button secondary label="Save sound" disabled={disabled||picking} onPress={()=>void(async()=>{try{setError(null);await apply(audioSettings(mix,voice,start,end,volume));}catch(e){setError(e instanceof Error?e.message:'That didn’t save. Try again.');}})()}/>
  {mix.track&&<Button secondary compact label="Remove music" disabled={disabled||picking} onPress={()=>void apply({originalVolume:mix.originalVolume}).catch(()=>setError('Couldn’t remove the music. Try again.'))}/>}
  <ToggleRow label="I’m allowed to use this music in my video" value={agreed} onValueChange={setAgreed} disabled={disabled||picking}/>
  <Button secondary label={picking?'Adding your music':mix.track?'Pick different music':'Add music from Files'} disabled={disabled||picking||!agreed} onPress={()=>void choose()}/>
  <Text style={styles.dim}>A sound you’re allowed to use on TikTok isn’t always allowed on Instagram. Check before you post it in both.</Text>
 </View></Disclosure>;
}
