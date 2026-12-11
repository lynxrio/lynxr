import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { AppState } from 'react-native';
export function Preview({ uri, start = 0, height = 340 }: { uri: string; start?: number; height?: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
  });
  useEffect(() => {
    player.currentTime = start;
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => {
      sub.remove();
      player.pause();
    };
  }, [player, start]);
  return (
    <VideoView
      accessibilityLabel="Video preview"
      player={player}
      style={{ width: '100%', height }}
      nativeControls
      contentFit="contain"
    />
  );
}
