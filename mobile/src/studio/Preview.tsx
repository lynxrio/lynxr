import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { color, ErrorText } from '../ui';
import { studioService } from './service';

/** Resolves only validated local project paths; account changes hide old media immediately. */
export function LocalPreview({ owner, project, file, start = 0, end, height = 280 }: { owner: string; project: string; file: string; start?: number; end?: number; height?: number }) {
  const api = useMemo(() => studioService(owner), [owner]);
  const key = `${owner}:${project}:${file}`;
  const [source, setSource] = useState<{ key: string; uri?: string; error?: string } | null>(null);
  useEffect(() => {
    let active = true;
    void api.uri(project, file).then(uri => { if (active) setSource({ key, uri }); }).catch(() => { if (active) setSource({ key, error: 'Preview unavailable. Your original is retained; try opening the take again.' }); });
    return () => { active = false; };
  }, [api, project, file, key]);
  return <View style={{ minHeight: height, backgroundColor: '#000', borderRadius: 16, overflow: 'hidden', justifyContent: 'center' }}>
    {source?.key === key && source.uri ? <Preview uri={source.uri} start={start} end={end} height={height}/> : source?.key === key && source.error ? <View style={{ padding: 16 }}><ErrorText message={source.error}/></View> : <ActivityIndicator color={color.dim}/>}
  </View>;
}
export function Preview({ uri, start = 0, end, portrait = false, height = 340 }: { uri: string; start?: number; end?:number; portrait?:boolean; height?: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
  });
  const [status, setStatus] = useState(player.status);
  useEffect(() => {
    setStatus(player.status);
    const sub = player.addListener('statusChange', event => setStatus(event.status));
    return () => sub.remove();
  }, [player]);
  useEffect(() => {
    player.currentTime = start;
    player.timeUpdateEventInterval=0.1;
    const time=player.addListener('timeUpdate',event=>{
      if(event.currentTime<start-0.1)player.currentTime=start;
      if(end!==undefined && event.currentTime>=end && player.playing){player.pause();player.currentTime=end;}
      else if(end!==undefined && event.currentTime>end+0.1)player.currentTime=end;
    });
    const playing=player.addListener('playingChange',event=>{
      if(event.isPlaying && end!==undefined && player.currentTime>=end-0.02)player.currentTime=start;
    });
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => {
      sub.remove();
      time.remove();playing.remove();
      player.pause();
    };
  }, [player, start,end]);
  return <View style={{ width: portrait ? height*9/16 : '100%', height, alignSelf:'center', backgroundColor:'#000' }}>
    <VideoView
      accessibilityLabel={portrait ? '9:16 center crop framing preview' : 'Video preview'}
      player={player}
      accessibilityValue={{text:status === 'readyToPlay' ? 'Ready' : status === 'error' ? 'Unavailable' : 'Loading'}}
      style={{ width:'100%',height }}
      nativeControls
      contentFit={portrait ? 'cover' : 'contain'}
    />
    {status === 'error' && <View style={{position:'absolute',left:16,right:16,top:16}}><ErrorText message="Video preview unavailable. Your original is retained; reopen this take to retry."/></View>}
    {(status === 'loading' || status === 'idle') && <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0,alignItems:'center',justifyContent:'center'}}><ActivityIndicator accessibilityLabel="Loading video preview" color={color.dim}/></View>}
  </View>;
}
