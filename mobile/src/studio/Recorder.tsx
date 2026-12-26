import { analytics } from '../analytics';
import { Button, Icon, Press, Text } from '../ui';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Animated, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '../haptics';
import { Lens, ownTouch, useCameraTouch, useZoom, ZoomLabel } from './CameraLens';
import { desktop } from '../theme';
import { Drawn, Ground, Pixels, Sign, Slab } from '../blocks/blocks';
import { inBlocks } from '../blocks/on';
import { settle, useReducedMotion } from '../motion';
import { useLanded } from '../redesign/front';
import { room, useHold, useKeyboard, useNoBar } from '../redesign/stay';
import type { Shot } from './model';
import { followSpeech, followStart, followTarget, spokenWords } from './follow';
import {readProfile,type VoiceSummary} from '../../../shared/creator-profile';
import {useLibrary} from '../library';
import {studioService} from './service';
import {prompterPixelsPerSecond} from './prompter-pace';
import { keepRetouch, natural, retouchOn } from './retouch';

// Capture is a full-screen native viewfinder; controls and words never enter the video.
const onCamera = desktop.onCamera, shade = (alpha: number) => `rgba(20, 20, 18, ${alpha})`;
function Control({ label, children, onPress, disabled = false, selected = false }: {
  label: string; children: ReactNode; onPress: () => void; disabled?: boolean; selected?: boolean;
}) {
  return <Press {...ownTouch} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={[s.control, disabled && s.dimmed]}><Slab kind={selected ? 'primary' : 'secondary'}/>{children}</Press>;
}
export type RollScript = { id: string; text: string }[];
/** `roll` keeps the camera running over several lines; without it, one shot is recorded at a time. */
export function Recorder({ owner, project, shot, roll, words, plain, edit, close, saved, previous, next, position, total, on = true }: {
  /** Not yet: everything but the camera itself. */ on?: boolean;
  /** Opens what the teleprompter says, to add or change it. With this and no `roll`, there are no words yet. */ words?: () => void;
  /** Just the camera: this one has no words and isn't asked for any. */ plain?: boolean;
  /** Keeps what they changed in the words, tapped right where they read them. */ edit?: (text: string) => Promise<void>;
  owner: string; project: string; shot: Shot; roll?: RollScript; /** Left out, there is no way back but the bar. */ close?: () => void; saved: () => void;
  previous?: () => void; next?: () => void; position: number; total: number;
}) {
  const spoken = roll ? roll.map(line => line.text).join('\n') : shot.spoken;
  const bare = (!!words || !!plain) && !roll, longest = roll || bare ? 600 : 180;
  const [facing, setFacing] = useState('front');
  const [recording, setRecording] = useState(false);
  const [state, setState] = useState('loading'), [attempt, setAttempt] = useState(0);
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
  const [retouch, setRetouch] = useState(retouchOn);
  const [message, setMessage] = useState('');
  const [shows, setPrompt] = useState(true), prompt = shows && !bare;
  const [settings, setSettings] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'error'>('idle');
  const [matchedWords, setMatchedWords] = useState(0);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The words hang right under the island, or at the very top on a phone without one, so eyes stay by the lens.
  const top = Platform.OS === 'ios' && insets.top >= 59 ? insets.top - 6 : insets.top + 4;
  // Short words get a pill their own size. Longer ones stop at three lines and move along.
  const [wordsTall, setWordsTall] = useState(0), [wordsWide, setWordsWide] = useState<number[]>([]);
  const step = font * (roll ? 1.28 : 1.3), most = step * 3 + font * 0.7, fits = wordsTall <= most;
  const measured = (i: number) => (e: { nativeEvent: { lines: { width: number }[] } }) => {
    const wide = Math.ceil(Math.max(0, ...e.nativeEvent.lines.map(l => l.width)));
    setWordsWide(was => was[i] === wide ? was : Object.assign([...was], { [i]: wide }));
  };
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
      if (value !== 'active') { void kept.current(); setCountdown(null); setPlaying(false); setRecording(false); }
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
  // Tapping the words changes them, but never while it films, so a stray tap can't spoil a take.
  const [typed, setTyped] = useState<string | null>(null), editing = typed !== null, keeping = useRef(false), keys = useKeyboard();
  const keep = async () => {
    if (typed === null || keeping.current) return;
    if (!typed.trim() || typed === spoken) { setTyped(null); setMessage(''); return; }
    keeping.current = true;
    try { await edit!(typed); setTyped(null); setMessage(''); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'That didn’t save. Try again.'); }
    finally { keeping.current = false; }
  };
  const kept = useRef(keep); kept.current = keep;
  useHold(editing);
  const busy = recording || state === 'recording' || state === 'finishing' || countdown !== null;
  // The bar is there until they film. Its room is kept, so the button never moves under their finger.
  useNoBar(busy || editing);
  // The ice drops out of the way while it films, so all of the shot shows.
  const reduced = useReducedMotion(), away = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(away, { toValue: busy ? 1 : 0, duration: reduced ? 0 : 320, easing: settle, useNativeDriver: true }).start(); }, [busy, reduced, away]);
  // On a page they can swipe to, the camera runs only while they are on it.
  const live = useLanded() && on;
  useEffect(() => { if (live) return; setState('loading'); setMessage(''); setCountdown(null); setPlaying(false); setRecording(false); }, [live]);
  const ready = state === 'ready' || state === 'saved';
  // A stop pressed before the camera has really started would be missed, and it would keep filming.
  const stuck = state === 'finishing' || !ready && !busy || recording && state !== 'recording';
  const zoom = useZoom();
  // Not while it films: switching cameras would end the take.
  const flip = () => { if (busy || !live || editing) return; haptic('tap'); zoom.set(1); setState('loading'); setFacing(facing === 'front' ? 'back' : 'front'); };
  const { touches, pinching } = useCameraTouch(zoom, flip);
  const recordLabel = recording ? (roll ? 'Done' : 'Stop recording') : countdown !== null ? 'Cancel countdown' : roll ? 'Film it' : 'Record take';
  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  function toggleRecording() {
    if (editing) { void keep(); return; }
    if (recording) { setRecording(false); setPlaying(false); setState('finishing'); }
    else if (countdown !== null) setCountdown(null);
    else { resetPrompt(); setElapsed(0); setMessage(''); if (useCountdown) setCountdown(3); else setRecording(true); }
  }
  // The button says the rest. Its room stays, so the button never moves.
  const label = recording ? (roll ? 'Keep rolling. We keep the best take.' : 'Tap to stop') : countdown !== null ? 'Tap to cancel' : state === 'error' ? 'The camera isn’t available' : '';
  const listening = voiceState === 'listening';
  const currentLine = roll ? lineAt(matchedWords) : 0;
  const hint = voiceState === 'error' ? 'We can’t hear you right now. Drag to scroll, it’s still recording.'
    : listening ? (playing ? (matchedWords ? 'Following your voice' : 'Listening') : 'Paused. Tap play to follow your voice.') : 'Only you see these words.';
  return <View style={s.screen} {...touches}>
    {live && <Lens key={attempt} zoom={zoom} style={StyleSheet.absoluteFill} ownerId={owner} projectId={project} shotId={shot.id} maxSeconds={longest}
      retouch={retouch ? natural : 0} facing={facing} recording={recording} voiceFollow={state === 'recording' && prompt} onState={(e) => {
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
      }} />}
    <View pointerEvents="box-none" style={[s.overlay, { paddingTop: top, paddingBottom: insets.bottom + room(insets.bottom) }]}>
      {bare && words && <View {...(busy ? { pointerEvents: 'none' as const, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const } : {})} style={{ alignItems: 'center', opacity: busy ? 0 : 1 }}><View {...ownTouch}><Button secondary compact label="Add a script" onPress={words}/></View></View>}
      {prompt && editing && <View {...ownTouch} style={[s.editor, { width: width - 24, maxHeight: Math.max(step * 2 + 20, height - keys - top - 84) }]}>
        <TextInput autoFocus multiline accessibilityLabel="Your script" value={typed} onChangeText={setTyped} keyboardAppearance="dark" selectionColor={desktop.ember}
          maxFontSizeMultiplier={1} style={[s.words, { fontSize: font, lineHeight: font * 1.28, flexShrink: 1, paddingTop: 0, paddingBottom: 0 }]}/>
      </View>}
      {prompt && !editing && <View>
        <View style={{ height: Math.min(wordsTall || step, most) + 20, opacity: wordsTall ? 1 : 0 }}>
        <View style={[s.pill, { width: Math.min(width - 24, Math.max(120, ...wordsWide.slice(0, roll?.length ?? 1)) + 44) }]}/>
        <ScrollView ref={scroll} scrollEnabled={!pinching && !fits} style={s.scroll} showsVerticalScrollIndicator={false}
          onLayout={e => { viewport.current = e.nativeEvent.layout.height; }}
          onContentSizeChange={(_, h) => { contentHeight.current = h; }}
          onScroll={e => { offset.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={50} onScrollBeginDrag={() => { if (roll) holdUntil.current = Infinity; else setPlaying(false); }}
          onScrollEndDrag={() => { if (roll) holdUntil.current = Date.now() + 2500; }}>
          <Pressable disabled={!edit || busy} accessible={!!edit && !busy} accessibilityRole="button" accessibilityLabel={spoken || undefined} accessibilityHint="Lets you change the words."
            onPress={() => { if (pinching) return; haptic('tap'); setSettings(false); setMessage(''); setTyped(spoken ?? ''); }}
            style={{ gap: roll ? font * 0.35 : 0 }} onLayout={e => setWordsTall(e.nativeEvent.layout.height)}>{roll ? roll.map((line, i) => <Text own key={line.id} onTextLayout={measured(i)} accessibilityState={{ selected: i === currentLine }}
            onLayout={e => { const { y, height: h } = e.nativeEvent.layout; lineBoxes.current[i] = { y, height: h }; }}
            style={[s.words, { fontSize: font, lineHeight: font * 1.28, opacity: voiceState !== 'error' && i !== currentLine ? 0.55 : 1 }]}>{line.text}</Text>)
            : <Text own={!!shot.spoken} onTextLayout={measured(0)} onLayout={e=>setTextHeight(e.nativeEvent.layout.height)} style={[s.words, { fontSize: font, lineHeight: font * 1.3 }, !shot.spoken && { opacity: 0.8 }]}>
              {shot.spoken || (shot.spoken === null ? 'No words here. Just film.' : 'No words in this one. Show, don’t tell.')}
            </Text>}</Pressable>
        </ScrollView>
        </View>
        {(!roll || voiceState === 'error') && <View style={s.hintRow}>
          <View style={s.notice}><Text accessibilityLiveRegion="polite" style={s.message}>{hint}</Text></View>
          {!roll && !!shot.spoken && <Control label={playing ? 'Pause prompter' : 'Play prompter'} selected={playing} onPress={() => setPlaying(!playing)}>
            <Sign name={playing?'pause':'play'} tint={onCamera}/>
          </Control>}
        </View>}
      </View>}
      {editing ? <View style={[s.header, { justifyContent: 'center' }]}><Control label="Done" onPress={() => void keep()}><Pixels size={20} tint={onCamera}>Done</Pixels></Control></View> : <View style={s.header}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {close && <Control label={words || plain ? 'Back' : 'Back to shots'} disabled={busy} onPress={close}><Icon name="chevron.left" fallback="‹" size={20} tint={onCamera}/></Control>}
          <Control label="Natural filter" disabled={busy} selected={retouch} onPress={() => { haptic('tick'); setRetouch(!retouch); keepRetouch(!retouch); }}>
            <Sign name="sparkle" tint={onCamera}/>
          </Control>
        </View>
        <View style={s.badge} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${bare ? 'Camera' : roll ? 'Your script' : `Shot ${position} of ${total}`}, ${state === 'recording' ? `recording, ${time}` : state === 'error' ? 'camera unavailable' : state}`}>
          {state === 'recording' && <View style={s.dot} />}
          <Text style={s.clock}>{state === 'recording' ? longest - elapsed <= 15 ? `${Math.max(0, longest - elapsed)}s left` : time : state === 'saved' ? 'Saved' : roll || bare ? '' : `${position} of ${total}`}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Control label={facing === 'front' ? 'Use rear camera' : 'Use front camera'} disabled={busy} onPress={flip}>
            <Sign name="flip" tint={onCamera}/>
          </Control>
          <Control label="Prompter settings" disabled={busy} selected={settings && !busy} onPress={() => setSettings(!settings)}>
            <Sign name="words" tint={onCamera}/>
          </Control>
        </View>
      </View>}
      {settings && !busy && <View style={s.settings}>
        {!!roll && words && <Control label="Change the script" onPress={() => { setSettings(false); words(); }}><Pixels size={20} tint={onCamera}>Change script</Pixels></Control>}
        {!bare && <Control label={`Text ${font}`} onPress={() => setFont(font >= 42 ? 24 : font + 6)}><Pixels size={20} tint={onCamera}>Text size {font}</Pixels></Control>}
        <Control label={useCountdown ? 'Countdown on' : 'Countdown off'} disabled={busy} onPress={() => setUseCountdown(!useCountdown)}><Pixels size={20} tint={onCamera}>{useCountdown ? '3 second timer' : 'No timer'}</Pixels></Control>
        {!bare && <Control label={prompt ? 'Hide prompter' : 'Show prompter'} disabled={!!roll && busy} onPress={() => { setPrompt(!prompt); setPlaying(false); }}><Pixels size={20} tint={onCamera}>{prompt ? 'Hide words' : 'Show words'}</Pixels></Control>}
        {!roll && !bare && <Control label={`Speed ${speed}`} onPress={() => {setUsePace(false);setSpeed(speed >= 60 ? 12 : speed + 12);}}><Pixels size={20} tint={onCamera}>Speed {speed}</Pixels></Control>}
        {!roll && !bare && pace && <Control label={`Use my pace, ${pace.suggestedWpm} words a minute`} selected={usePace} onPress={()=>setUsePace(!usePace)}><Pixels size={20} tint={onCamera}>My pace</Pixels></Control>}
      </View>}
      {editing ? <Pressable accessible={false} style={{ flex: 1 }} onPress={() => void keep()}/> : <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="none"><ZoomLabel zoom={zoom}/></View>}
      {countdown !== null && <View pointerEvents="none" style={s.countdown}>
        <Pixels accessibilityLiveRegion="polite" size={150} shade={desktop.text}>{countdown}</Pixels>
      </View>}
      <View style={s.bottom}>
        {inBlocks && <Animated.View pointerEvents="none" style={[s.ice, { bottom: -Math.max(insets.bottom, 12), transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, 260] }) }] }]}><Ground fill="ice"/><View style={{ height: 6, backgroundColor: '#a5d2ff' }}/></Animated.View>}
        {live&&(state==='loading'||state==='finishing')&&<View style={s.notice} accessibilityLiveRegion="polite" accessibilityState={{busy:true}}>
          <ActivityIndicator color={onCamera}/><Text style={s.message}>{state==='loading'?'Opening your camera':'Saving your video'}</Text>
        </View>}
        {!!message && <View style={s.notice}><Text accessibilityRole={state === 'error' ? 'alert' : undefined} style={s.message}>{message}</Text></View>}
        {state === 'error' && (/in settings/i.test(message)
          ? <Control label="Open permission settings" onPress={() => void Linking.openSettings()}><Pixels size={20} tint={onCamera}>Open iPhone settings</Pixels></Control>
          : <Control label="Try the camera again" onPress={() => { setMessage(''); setState('loading'); setAttempt(n => n + 1); }}><Pixels size={20} tint={onCamera}>Try again</Pixels></Control>)}
        {!busy && !roll && !!shot.visual && <View style={s.notice}><Text own numberOfLines={3} style={s.message}>{shot.visual}</Text></View>}
        <View style={s.captureRow}>
          {!roll && total > 1 && !busy && <Control label="Previous beat" disabled={!previous} onPress={() => previous?.()}><Sign name="left" tint={onCamera}/></Control>}
          <Press {...ownTouch} accessibilityRole="button" accessibilityLabel={recordLabel}
            accessibilityHint={recording ? 'Stops and keeps this recording.' : 'Starts recording video and sound.'}
            accessibilityState={{ disabled: stuck }}
            disabled={stuck} onPress={toggleRecording}
            style={[roll && recording ? s.done : s.recordRing, live && (!ready && !busy || state === 'finishing') && s.dimmed]}>
            {roll && recording ? <><Slab kind="plain"/><Pixels size={30} tint={desktop.text}>Done</Pixels></> : <View style={[s.recordCore, recording && s.stopCore]}>{inBlocks && <><Ground fill="red"/><View style={s.coreTop}/><View style={s.coreFoot}/></>}</View>}
          </Press>
          {!roll && total > 1 && !busy && <Control label="Next beat" disabled={!next} onPress={() => next?.()}><Sign name="right" tint={onCamera}/></Control>}
        </View>
        <View style={{ minHeight: 18 }}>{!!label && <Text style={s.captureLabel}>{label}</Text>}</View>
      </View>
    </View>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: desktop.camera },
  overlay: { flex: 1, paddingHorizontal: 20 },
  pill: { position: 'absolute', alignSelf: 'center', top: 0, bottom: 0, borderRadius: inBlocks ? 0 : 29, backgroundColor: shade(0.88) },
  editor: { alignSelf: 'center', borderRadius: inBlocks ? 0 : 29, backgroundColor: shade(0.94), paddingVertical: 14, paddingHorizontal: 22 },
  scroll: { flex: 1, marginVertical: 10, marginHorizontal: 2 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, marginTop: 8 },
  control: { minWidth: 46, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11, paddingBottom: inBlocks ? 3 : 0, flexDirection: 'row' },
  dimmed: { opacity: 0.35 },
  badge: { position: 'absolute', left: 100, right: 100, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  clock: { color: onCamera, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'], textShadowColor: shade(0.8), textShadowRadius: 5 },
  dot: { width: 10, height: 10, borderRadius: inBlocks ? 0 : 5, backgroundColor: desktop.ember },
  words: { color: onCamera, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  hintRow: { minHeight: 46, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  settings: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: 6 },
  bottom: { gap: 10, alignItems: 'center', paddingTop: 22 },
  ice: { position: 'absolute', top: 0, left: -20, right: -20, overflow: 'hidden' },
  coreTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 5, backgroundColor: '#ff8f78' },
  coreFoot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 7, backgroundColor: '#8d2412' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, borderWidth: inBlocks ? 3 : 0, borderRadius: inBlocks ? 0 : 20, borderColor: desktop.text, backgroundColor: shade(0.82) },
  message: { color: onCamera, fontSize: 15, lineHeight: 21, flexShrink: 1 },
  captureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 34, minHeight: 88 },
  recordRing: { width: 84, height: 84, borderRadius: inBlocks ? 0 : 42, borderColor: onCamera, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  recordCore: { width: 68, height: 68, overflow: 'hidden', borderRadius: inBlocks ? 0 : 34, backgroundColor: desktop.ember },
  stopCore: { width: 34, height: 34, borderRadius: inBlocks ? 0 : 9 },
  done: { minWidth: 200, height: 72, paddingBottom: inBlocks ? 3 : 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  captureLabel: { color: onCamera, fontSize: 15, textAlign: 'center', textShadowColor: shade(0.8), textShadowRadius: 5 },
  countdown: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
});
