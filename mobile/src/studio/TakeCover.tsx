import { desktop } from '../theme';
import { useBlocks } from '../blocks/blocks';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { color, Icon } from '../ui';
import { studioService } from './service';

/** A paused frame from an existing owner-scoped take, never an invented thumbnail. */
export function TakeCover({ owner, project, file, start = 0, fill = false }: { owner: string; project: string; file?: string; start?: number; fill?: boolean }) {
  const api = useMemo(() => studioService(owner), [owner]);
  const [source, setSource] = useState<{ key: string; uri: string } | null>(null);
  const key = `${owner}:${project}:${file ?? ''}`;
  useEffect(() => {
    let current = true;
    if (file) void api.uri(project, file).then(uri => { if (current) setSource({ key, uri }); }).catch(() => { if (current) setSource(null); });
    return () => { current = false; };
  }, [api, project, file, key]);
  const blocks = !!useBlocks();
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ ...(fill ? { position: 'absolute', inset: 0 } as const : { width: 52, height: 76, ...(blocks ? { borderWidth: 3, borderColor: desktop.text } : { borderRadius: 14 }) }), overflow: 'hidden', backgroundColor: color.softInk, justifyContent: 'center', alignItems: 'center' }}>
    {source?.key === key ? <Frame key={key} uri={source.uri} start={start}/> : <Icon name="video" fallback="▷" tint={color.dim}/>}
  </View>;
}
function Frame({ uri, start }: { uri: string; start: number }) {
  const player = useVideoPlayer({ uri }, p => { p.muted = true; p.currentTime = start; });
  const [ready, setReady] = useState(player.status === 'readyToPlay');
  useEffect(() => {
    setReady(player.status === 'readyToPlay');
    const sub = player.addListener('statusChange', event => setReady(event.status === 'readyToPlay'));
    return () => sub.remove();
  }, [player]);
  return <>
    <VideoView allowsVideoFrameAnalysis={false} player={player} nativeControls={false} contentFit="cover" style={{ position:'absolute', width:'100%', height:'100%', opacity:ready?1:0 }}/>
    {!ready && <Icon name="video" fallback="▷" tint={color.dim}/>}
  </>;
}
