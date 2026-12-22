import {useEffect,useState} from 'react';
import {View,AppState} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {useVideoPlayer} from 'expo-video';
import {File,Paths} from 'expo-file-system';
import {importPickedAudio} from './import';
import type {AudioMix,Project} from './model';
import {studioService} from './service';
import {audioSettings} from './audio';
import {Button,Disclosure,ErrorText,Field,Text,ToggleRow,color,styles} from '../ui';

function AudioPlayback({uri,start,end,volume}:{uri:string;start:number;end:number;volume:number}){
 const player=useVideoPlayer({uri},p=>{p.loop=false;});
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
 return <><Button secondary compact label={!ready&&!error?'Loading audio…':playing?'Pause audio':'Preview saved audio trim'} disabled={!ready||error} onPress={()=>{if(playing)player.pause();else player.play();}}/><ErrorText message={error?'Audio preview unavailable. Your original is retained.':null}/></>;
}
export function AudioEditor({owner,project,disabled,apply,importTrack}:{owner:string;project:Project;disabled:boolean;apply:(mix:AudioMix)=>Promise<void>;importTrack:(uri:string,agreed:boolean)=>Promise<void>}){
 const mix=project.audioMix??{originalVolume:1};
 const [voice,setVoice]=useState('100'),[start,setStart]=useState('0'),[end,setEnd]=useState(''),[volume,setVolume]=useState('50');
 const [agreed,setAgreed]=useState(false),[error,setError]=useState<string|null>(null),[uri,setURI]=useState<string|null>(null);
 const [picking,setPicking]=useState(false);
 useEffect(()=>{setVoice(String(Math.round(mix.originalVolume*100)));setStart(String(mix.track?.trimStart??0));setEnd(String(mix.track?.trimEnd??''));setVolume(String(Math.round((mix.track?.volume??0.5)*100)));setError(null);},[project.revision,owner,project.id]);
 useEffect(()=>{
  let active=true;setURI(null);
  if(project.ownerId===owner&&mix.track)void studioService(owner).uri(project.id,mix.track.file).then(value=>{if(active)setURI(value);}).catch(()=>{if(active)setError('Imported audio is unavailable. Choose another file or remove it.');});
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
  }catch(e){setError(e instanceof Error?e.message:'Audio import did not finish. Your existing audio is retained.');}
  finally{setPicking(false);}
 }
 if(project.ownerId!==owner)return <ErrorText message="Account changed. Reopen your project."/>;
 return <Disclosure label="Audio" detail={mix.track?'Imported soundtrack and original sound':'Original sound · optional local soundtrack'}>
  <Text style={styles.dim}>Your recorded sound stays original. Imported audio stays on this iPhone and starts with the video. A shorter track ends naturally; it is not looped.</Text>
  <Text style={styles.kicker}>Original sound volume (%)</Text>
  <Field accessibilityLabel="Original sound volume percent" keyboardType="decimal-pad" value={voice} onChangeText={setVoice} editable={!disabled&&!picking}/>
  {mix.track&&<>
   {project.takes.some(t=>t.speech?.cues.length)&&<><Text style={styles.dim}>Soundtrack suggestion: keep your imported track quiet under recognized speech. Start at 15%, then listen to the rendered mix; musical fit is your choice.</Text><Button secondary label="Use suggested speech-first soundtrack mix" disabled={disabled||picking} onPress={()=>void apply({...mix,originalVolume:1,track:{...mix.track!,volume:.15}}).catch(e=>setError(e.message))}/></>}
   <Text style={styles.kicker}>Imported audio · {mix.track.duration.toFixed(1)} seconds</Text>
   <View accessible accessibilityLabel="Measured amplitude waveform of imported audio" style={{height:56,flexDirection:'row',alignItems:'center',gap:2}}>
    {mix.track.waveform.map((peak,i)=><View key={i} style={{flex:1,height:Math.max(2,peak*52),backgroundColor:color.accent}}/>)}
   </View>
   {uri&&!disabled&&!picking&&<AudioPlayback key={`${owner}:${project.id}:${mix.track.file}`} uri={uri} start={mix.track.trimStart} end={mix.track.trimEnd} volume={mix.track.volume}/>}
   <Text style={styles.kicker}>Start (seconds)</Text><Field accessibilityLabel="Audio trim start seconds" keyboardType="decimal-pad" value={start} onChangeText={setStart} editable={!disabled&&!picking}/>
   <Text style={styles.kicker}>End (seconds)</Text><Field accessibilityLabel="Audio trim end seconds" keyboardType="decimal-pad" value={end} onChangeText={setEnd} editable={!disabled&&!picking}/>
   <Text style={styles.kicker}>Imported audio volume (%)</Text><Field accessibilityLabel="Imported audio volume percent" keyboardType="decimal-pad" value={volume} onChangeText={setVolume} editable={!disabled&&!picking}/>
   <Text style={styles.dim}>Preview plays the saved trim. Apply changes, then review your finished video to hear the mix.</Text>
  </>}
  <ErrorText message={error}/>
  <Button secondary label="Apply audio changes" disabled={disabled||picking} onPress={()=>void(async()=>{try{setError(null);await apply(audioSettings(mix,voice,start,end,volume));}catch(e){setError(e instanceof Error?e.message:'Audio changes were not saved.');}})()}/>
  {mix.track&&<Button secondary compact label="Remove imported audio" disabled={disabled||picking} onPress={()=>void apply({originalVolume:mix.originalVolume}).catch(()=>setError('Couldn’t remove the track. Try again.'))}/>}
  <ToggleRow label="I have permission to use this audio in my video" value={agreed} onValueChange={setAgreed} disabled={disabled||picking}/>
  <Button secondary label={picking?'Importing audio…':mix.track?'Choose another audio file':'Import audio from Files'} disabled={disabled||picking||!agreed} onPress={()=>void choose()}/>
  <Text style={styles.dim}>Removal detaches the track; imported bytes remain locally. Platform music discovery is not yet available. TikTok music permissions do not grant cross-platform export rights.</Text>
 </Disclosure>;
}
