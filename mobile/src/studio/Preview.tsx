import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { AppState } from 'react-native';
export function Preview({ uri, start = 0, end, portrait = false, height = 340 }: { uri: string; start?: number; end?:number; portrait?:boolean; height?: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
  });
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
  return (
    <VideoView
      accessibilityLabel={portrait ? '9:16 center crop framing preview' : 'Video preview'}
      player={player}
      style={{ width:portrait ? height*9/16 : '100%',height,alignSelf:'center' }}
      nativeControls
      contentFit={portrait ? 'cover' : 'contain'}
    />
  );
}
