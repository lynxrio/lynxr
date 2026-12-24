import { analytics } from '../analytics';
import { Icon, Loud, Press, Text } from '../ui';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Linking, PanResponder, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '../haptics';
import { StudioCamera } from '../../modules/lynxr-studio';
import { desktop } from '../theme';
import type { Shot } from './model';
import { followSpeech, followStart, followTarget, spokenWords } from './follow';
import {readProfile,type VoiceSummary} from '../../../shared/creator-profile';
import {useLibrary} from '../library';
import {studioService} from './service';
import {prompterPixelsPerSecond} from './prompter-pace';

// Capture is a full-screen native viewfinder; controls and words never enter the video.
const onCamera = desktop.onCamera, shade = (alpha: number) => `rgba(20, 20, 18, ${alpha})`;
function Control({ label, children, onPress, disabled = false, selected = false }: {
  label: string; children: ReactNode; onPress: () => void; disabled?: boolean; selected?: boolean;
}) {
  return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={[s.control, selected && s.selected, disabled && s.dimmed]}>{children}</Press>;
}
export type RollScript = { id: string; text: string }[];
/** `roll` keeps the camera running over several lines; without it, one shot is recorded at a time. */
export function Recorder({ owner, project, shot, roll, close, saved, previous, next, position, total }: {
  owner: string; project: string; shot: Shot; roll?: RollScript; close: () => void; saved: () => void;
  previous?: () => void; next?: () => void; position: number; total: number;
}) {
  const spoken = roll ? roll.map(line => line.text).join('\n') : shot.spoken;
  const [facing, setFacing] = useState('front');
  const [recording, setRecording] = useState(false);
  const [state, setState] = useState('loading');
  const [font, setFont] = useState(roll ? 30 : 27);
  const [speed, setSpeed] = useState(24);
  const [localPace,setLocalPace]=useState<VoiceSummary|null>(null);
  const [usePace,setUsePace]=useState(true);
  const [textHeight,setTextHeight]=useState(0);
  const {data:creator}=useLibrary();
  let cloudPace:VoiceSummary|null=null;
  try{cloudPace=readProfile(creator??{}).voiceCalibration??null;}catch{/* Old/incompatible profile never blocks camera or manual speed. */}
  const pace=localPace??cloudPace;
  const pixelsPerSecond=usePace&&pace?prompterPixelsPerSecond(pace.suggestedWpm,spokenWords(spoken??'').length,textHeight):speed;
  useEffect(()=>{
    let active=true;
    void studioService(owner).voiceSnapshot().then(s=>{if(active)setLocalPace(s.summary??null);}).catch(()=>{/* Manual speed remains available. */});
    return()=>{active=false;};
  },[owner]);
  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [useCountdown, setUseCountdown] = useState(true);
  const [message, setMessage] = useState('');
  const [prompt, setPrompt] = useState(true);
  const [settings, setSettings] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'error'>('idle');
  const [readingHeight, setReadingHeight] = useState(0);
  const [matchedWords, setMatchedWords] = useState(0);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const defaultBoxW = Math.max(220, width - 40);
  const defaultBoxH = Math.round(height * (roll ? 0.42 : 0.31));
  const defaultBoxX = 20;
  const defaultBoxY = insets.top + 60;
  const minBoxW = 200;
  const maxBoxW = Math.max(minBoxW, width - 16);
  const minBoxH = 120;
  const maxBoxH = Math.round(height * 0.62);
  const clampBox = (b: { x: number; y: number; w: number; h: number }) => {
    const w = Math.min(maxBoxW, Math.max(minBoxW, b.w));
    const h = Math.min(maxBoxH, Math.max(minBoxH, b.h));
    const x = Math.min(Math.max(8, width - w - 8), Math.max(8, b.x));
    const topLimit = insets.top + 54;
    const bottomLimit = Math.max(topLimit, height - Math.max(insets.bottom, 12) - 110 - h);
    const y = Math.min(bottomLimit, Math.max(topLimit, b.y));
    return { x, y, w, h };
  };
  const [box, setBox] = useState(() => ({ x: defaultBoxX, y: defaultBoxY, w: defaultBoxW, h: defaultBoxH }));
  const boxRef = useRef(box);
  boxRef.current = box;
  const dragStart = useRef(box);
  const moveResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragStart.current = boxRef.current; },
    onPanResponderMove: (_, g) => {
      setBox(clampBox({
        x: dragStart.current.x + g.dx,
        y: dragStart.current.y + g.dy,
        w: dragStart.current.w,
        h: dragStart.current.h,
      }));
    },
  })).current;
  const resizeResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragStart.current = boxRef.current; },
    onPanResponderMove: (_, g) => {
      setBox(clampBox({
        x: dragStart.current.x,
        y: dragStart.current.y,
        w: dragStart.current.w + g.dx,
        h: dragStart.current.h + g.dy,
      }));
    },
  })).current;
  const resetBox = () => setBox(clampBox({ x: defaultBoxX, y: defaultBoxY, w: defaultBoxW, h: defaultBoxH }));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0), contentHeight = useRef(0), viewport = useRef(0);
  const script = useRef<string[]>([]), follow = useRef(followStart()), targetOffset = useRef(0);
  const lineStarts = useRef<number[]>([]), lineBoxes = useRef<{ y: number; height: number }[]>([]), holdUntil = useRef(0);
  // Roll lines sit close to the lens; a single shot keeps its lower reading position.
  const readingAt = roll ? 0.06 : 0.3;
  const lineAt = (words: number) => {
    let at = 0;
    lineStarts.current.forEach((start, i) => { if (start <= words) at = i; });
    return at;
  };
  const rollTarget = (words: number) => {
    const at = lineAt(words), box = lineBoxes.current[at];
    if (!box) return targetOffset.current;
    const start = lineStarts.current[at]!, count = (lineStarts.current[at + 1] ?? script.current.length) - start;
    const inside = count > 0 ? Math.min(1, (words - start) / count) * Math.max(0, box.height - font * 2.4) : 0;
    return Math.min(maxOffset(), Math.max(0, box.y + inside - viewport.current * readingAt));
  };
  const maxOffset = () => Math.max(0, contentHeight.current - viewport.current);
  const resetPrompt = () => { follow.current = followStart(); setMatchedWords(0); targetOffset.current = 0; offset.current = 0; scroll.current?.scrollTo({ y: 0, animated: false }); };
  useEffect(() => {
    if (!playing || !prompt) return;
    const timer = setInterval(() => {
      if (voiceState === 'listening') {
        const delta = targetOffset.current - offset.current;
        if (roll) {
          if (Math.abs(delta) > 1 && Date.now() > holdUntil.current) { offset.current += delta * 0.16; scroll.current?.scrollTo({ y: offset.current, animated: false }); }
          return;
        }
        if (Math.abs(delta) > 1) {
          offset.current += Math.sign(delta) * Math.min(Math.abs(delta), Math.max(24,pixelsPerSecond) / 20);
          scroll.current?.scrollTo({ y: offset.current, animated: false });
        }
        return;
      }
      // Without a voice to follow, a roll waits for the creator's finger: retakes have no fixed pace.
      if (roll) return;
      offset.current = Math.min(maxOffset(), offset.current + pixelsPerSecond / 20);
      scroll.current?.scrollTo({ y: offset.current, animated: false });
      if (offset.current >= maxOffset()) setPlaying(false);
    }, 50);
    return () => clearInterval(timer);
  }, [playing, pixelsPerSecond, prompt, voiceState]);
  useEffect(() => {
    if (countdown === null) return;
    haptic(countdown === 0 ? 'hit' : 'tap');
    if (countdown === 0) { setCountdown(null); setRecording(true); return; }
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);
  useEffect(() => {
    if (state !== 'recording') return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250);
    return () => clearInterval(timer);
  }, [state]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (value) => {
      if (value !== 'active') { setCountdown(null); setPlaying(false); setRecording(false); }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    resetPrompt(); setPlaying(false);
    script.current = spokenWords(spoken ?? '');
    lineStarts.current = [];
    if (roll) roll.reduce((at, line) => { lineStarts.current.push(at); return at + spokenWords(line.text).length; }, 0);
    targetOffset.current = 0;
    setVoiceState('idle');
  }, [shot.id, spoken]);
  const busy = recording || state === 'recording' || state === 'finishing' || countdown !== null;
  const ready = state === 'ready' || state === 'saved';
  const recordLabel = recording ? (roll ? 'Done' : 'Stop recording') : countdown !== null ? 'Cancel countdown' : roll ? 'Film it' : 'Record take';
  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  function toggleRecording() {
    if (recording) { setRecording(false); setPlaying(false); setState('finishing'); }
    else if (countdown !== null) setCountdown(null);
    else { resetPrompt(); setElapsed(0); setMessage(''); if (useCountdown) setCountdown(3); else setRecording(true); }
  }
  const listening = voiceState === 'listening';
  const currentLine = roll ? lineAt(matchedWords) : 0;
  const hint = voiceState === 'error' ? 'We can’t hear you right now. Drag to scroll, it’s still recording.'
    : roll ? 'Mess up? Say the line again.'
      : listening ? (playing ? (matchedWords ? 'Following your voice' : 'Listening') : 'Paused. Tap play to follow your voice.') : 'Only you see these words.';
  return <View style={s.screen}>
    <StudioCamera style={StyleSheet.absoluteFill} ownerId={owner} projectId={project} shotId={shot.id} maxSeconds={roll ? 600 : 180}
      facing={facing} recording={recording} voiceFollow={state === 'recording' && prompt} onState={(e) => {
        const { state: value, message: detail } = e.nativeEvent;
        setState(value); setMessage(detail || '');
        if (value === 'recording') { setElapsed(0); setPlaying(prompt); setVoiceState(prompt ? 'listening' : 'idle'); }
        if (value === 'saved') { setRecording(false); setPlaying(false); setVoiceState('idle'); haptic('success'); analytics.capture(owner, { event: 'mobile_recording_saved' }); saved(); }
        if (value === 'error') { setCountdown(null); setRecording(false); setPlaying(false); setVoiceState('idle'); }
      }} onVoice={(e) => {
        const { transcript, final, error } = e.nativeEvent;
        if (error) { setVoiceState('error'); return; }
        follow.current = followSpeech(follow.current, script.current, transcript, final, roll ? lineStarts.current : undefined);
        if (!transcript) return;
        setMatchedWords(follow.current.at);
        targetOffset.current = roll ? rollTarget(follow.current.at)
          : Math.max(targetOffset.current, followTarget(follow.current.at, script.current.length, contentHeight.current, viewport.current, true));
      }} />
    <View pointerEvents="none" style={[s.shade, { height: height * (roll ? 0.62 : 0.55) }]} />
    <View pointerEvents="box-none" style={[s.overlay, { paddingTop: insets.top + 4, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={s.header}>
        <Control label="Back to shots" disabled={busy} onPress={close}><Icon name="xmark" fallback="×" tint={onCamera} size={20}/></Control>
        <View style={s.badge} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${roll ? 'Your script' : `Shot ${position} of ${total}`}, ${state === 'recording' ? `recording, ${time}` : state === 'error' ? 'camera unavailable' : state}`}>
          {state === 'recording' && <View style={s.dot} />}
          <Text style={s.clock}>{state === 'recording' ? time : state === 'saved' ? 'Saved' : roll ? (roll.length === 1 ? 'One line' : `${roll.length} lines`) : `${position} of ${total}`}</Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Control label={facing === 'front' ? 'Use rear camera' : 'Use front camera'} disabled={busy}
            onPress={() => { setState('loading'); setFacing(facing === 'front' ? 'back' : 'front'); }}>
            <Icon name="arrow.triangle.2.circlepath.camera" fallback="↻" size={22} tint={onCamera}/>
          </Control>
          <Control label="Prompter settings" selected={settings} onPress={() => setSettings(!settings)}>
            <Icon name="textformat.size" fallback="Aa" size={22} tint={onCamera}/>
          </Control>
        </View>
      </View>
      {settings && <View style={s.settings}>
        <Control label={`Text ${font}`} onPress={() => setFont(font >= 42 ? 24 : font + 6)}><Text style={s.label}>Text size {font}</Text></Control>
        <Control label="Reset prompter box" onPress={resetBox}><Text style={s.label}>Reset box</Text></Control>
        <Control label={useCountdown ? 'Countdown on' : 'Countdown off'} disabled={busy} onPress={() => setUseCountdown(!useCountdown)}><Text style={s.label}>{useCountdown ? '3 second timer' : 'No timer'}</Text></Control>
        <Control label={prompt ? 'Hide prompter' : 'Show prompter'} disabled={!!roll && busy} onPress={() => { setPrompt(!prompt); setPlaying(false); }}><Text style={s.label}>{prompt ? 'Hide words' : 'Show words'}</Text></Control>
        {!roll && <Control label={`Speed ${speed}`} onPress={() => {setUsePace(false);setSpeed(speed >= 60 ? 12 : speed + 12);}}><Text style={s.label}>Speed {speed}</Text></Control>}
        {!roll && pace && <Control label={`Use my pace, ${pace.suggestedWpm} words a minute`} selected={usePace} onPress={()=>setUsePace(!usePace)}><Text style={s.label}>My pace</Text></Control>}
      </View>}
      <View style={{ flex: 1 }} pointerEvents="none" />
      {prompt && <View style={[s.prompterBox, { left: box.x, top: box.y, width: box.w, height: box.h }]}>
        <View style={s.dragHandle} accessibilityRole="adjustable" accessibilityLabel="Drag to move teleprompter" {...moveResponder.panHandlers}>
          <View style={s.dragPill} />
        </View>
        <View style={{ flex: 1, overflow: 'hidden', width: '100%' }}>
          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: Math.min(28, readingHeight * readingAt), paddingBottom: Math.max(24, readingHeight * 0.35), paddingHorizontal: 14, gap: roll ? font * 0.7 : 0 }} showsVerticalScrollIndicator={false}
            onLayout={e => { viewport.current = e.nativeEvent.layout.height; setReadingHeight(viewport.current); }}
            onContentSizeChange={(_, h) => { contentHeight.current = h; }}
            onScroll={e => { offset.current = e.nativeEvent.contentOffset.y; }}
            scrollEventThrottle={50} onScrollBeginDrag={() => { if (roll) holdUntil.current = Infinity; else setPlaying(false); }}
            onScrollEndDrag={() => { if (roll) holdUntil.current = Date.now() + 2500; }}>
            {roll ? roll.map((line, i) => <Text own key={line.id} accessibilityState={{ selected: i === currentLine }}
              onLayout={e => { const { y, height: h } = e.nativeEvent.layout; lineBoxes.current[i] = { y, height: h }; }}
              style={[s.words, { fontSize: font, lineHeight: font * 1.28, opacity: voiceState !== 'error' && i !== currentLine ? 0.45 : 1 }]}>{line.text}</Text>)
              : <Text own={!!shot.spoken} onLayout={e=>setTextHeight(e.nativeEvent.layout.height)} style={[s.words, { fontSize: font, lineHeight: font * 1.3 }, !shot.spoken && { opacity: 0.8 }]}>
                {shot.spoken || (shot.spoken === null ? 'No words here. Just film.' : 'No words in this one. Show, don’t tell.')}
              </Text>}
          </ScrollView>
        </View>
        <View style={s.hintRow}>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={s.hint}>{hint}</Text>
          {!roll && !!shot.spoken && <Control label={playing ? 'Pause prompter' : 'Play prompter'} selected={playing} onPress={() => setPlaying(!playing)}>
            <Icon name={playing?'pause.fill':'play.fill'} fallback={playing?'Ⅱ':'▷'} size={17} tint={onCamera}/>
          </Control>}
          <View style={s.resizeHandle} accessibilityRole="adjustable" accessibilityLabel="Drag to resize teleprompter" {...resizeResponder.panHandlers}>
            <View style={s.resizeCorner} />
          </View>
        </View>
      </View>}
      {countdown !== null && <View pointerEvents="none" style={s.countdown}>
        <Loud accessibilityLiveRegion="polite" size={150} style={{ color: onCamera, fontVariant: ['tabular-nums'] }}>{countdown}</Loud>
      </View>}
      <View style={s.bottom}>
        {(state==='loading'||state==='finishing')&&<View style={s.notice} accessibilityLiveRegion="polite" accessibilityState={{busy:true}}>
          <ActivityIndicator color={onCamera}/><Text style={s.message}>{state==='loading'?'Opening your camera':'Saving your video'}</Text>
        </View>}
        {!!message && <View style={s.notice}><Text accessibilityRole={state === 'error' ? 'alert' : undefined} style={s.message}>{message}</Text></View>}
        {state === 'error' && <Control label="Open permission settings" onPress={() => void Linking.openSettings()}><Text style={s.label}>Open iPhone settings</Text></Control>}
        {!busy && !roll && !!shot.visual && <View style={s.notice}><Text own numberOfLines={3} style={s.message}>{shot.visual}</Text></View>}
        <View style={s.captureRow}>
          {!roll && total > 1 && !busy && <Control label="Previous beat" disabled={!previous} onPress={() => previous?.()}><Icon name="chevron.left" fallback="‹" size={22} tint={onCamera}/></Control>}
          <Press accessibilityRole="button" accessibilityLabel={recordLabel}
            accessibilityHint={recording ? 'Stops and keeps this recording.' : 'Starts recording video and sound.'}
            accessibilityState={{ disabled: state === 'finishing' || (!ready && !busy) }}
            disabled={state === 'finishing' || (!ready && !busy)} onPress={toggleRecording}
            style={[roll && recording ? s.done : s.recordRing, (!ready && !busy || state === 'finishing') && s.dimmed]}>
            {roll && recording ? <Text style={s.doneLabel}>Done</Text> : <View style={[s.recordCore, recording && s.stopCore]} />}
          </Press>
          {!roll && total > 1 && !busy && <Control label="Next beat" disabled={!next} onPress={() => next?.()}><Icon name="chevron.right" fallback="›" size={22} tint={onCamera}/></Control>}
        </View>
        <Text style={s.captureLabel}>{recording ? (roll ? 'Keep rolling. We keep the best take.' : 'Tap to stop') : countdown !== null ? 'Tap to cancel' : state === 'finishing' ? ' ' : state === 'error' ? 'The camera isn’t available' : 'Tap to film'}</Text>
      </View>
    </View>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: desktop.camera },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, backgroundImage: `linear-gradient(180deg, ${shade(0.8)} 0%, ${shade(0.62)} 45%, ${shade(0.3)} 78%, ${shade(0)} 100%)` },
  overlay: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -10, minHeight: 52 },
  control: { minWidth: 46, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, paddingHorizontal: 12, flexDirection: 'row' },
  selected: { backgroundColor: 'rgba(255, 253, 251, .18)' },
  dimmed: { opacity: 0.35 },
  badge: { position: 'absolute', left: 60, right: 100, height: 52, paddingLeft: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  clock: { color: onCamera, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: desktop.ember },
  words: { color: onCamera, fontWeight: '700', letterSpacing: -0.4, width: '100%', flexShrink: 1, textShadowColor: shade(0.6), textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  hintRow: { minHeight: 46, width: '100%', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  hint: { color: onCamera, fontSize: 15, fontWeight: '500', flexShrink: 1, textShadowColor: shade(0.8), textShadowRadius: 5 },
  settings: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', backgroundColor: shade(0.82), borderRadius: 24, padding: 4, marginBottom: 6 },
  label: { color: onCamera, fontSize: 15, fontWeight: '600' },
  bottom: { gap: 10, alignItems: 'center' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, borderRadius: 20, backgroundColor: shade(0.82) },
  message: { color: onCamera, fontSize: 15, lineHeight: 21, flexShrink: 1 },
  captureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 34, minHeight: 88 },
  recordRing: { width: 84, height: 84, borderRadius: 42, borderColor: onCamera, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  recordCore: { width: 66, height: 66, borderRadius: 33, backgroundColor: desktop.ember },
  stopCore: { width: 32, height: 32, borderRadius: 9 },
  done: { minWidth: 200, height: 72, borderRadius: 36, backgroundColor: onCamera, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  doneLabel: { color: desktop.camera, fontSize: 22, fontWeight: '700' },
  captureLabel: { color: onCamera, fontSize: 15, textAlign: 'center', textShadowColor: shade(0.8), textShadowRadius: 5 },
  countdown: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  prompterBox: { position: 'absolute', borderRadius: 18, backgroundColor: shade(0.32), borderWidth: 1, borderColor: 'rgba(255, 253, 251, 0.22)', overflow: 'hidden', zIndex: 10 },
  dragHandle: { height: 28, alignItems: 'center', justifyContent: 'center' },
  dragPill: { width: 42, height: 5, borderRadius: 3, backgroundColor: 'rgba(255, 253, 251, 0.55)' },
  resizeHandle: { width: 34, height: 34, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 8 },
  resizeCorner: { width: 12, height: 12, borderRightWidth: 2.5, borderBottomWidth: 2.5, borderColor: 'rgba(255, 253, 251, 0.75)', borderBottomRightRadius: 3 },
});
