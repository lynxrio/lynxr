import { analytics } from '../analytics';
import { Icon, Text } from '../ui';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StudioCamera } from '../../modules/lynxr-studio';
import { face } from '../theme';
import type { Shot } from './model';
import { followSpeech, followStart, followTarget, spokenWords } from './follow';
import {readProfile,type VoiceSummary} from '../../../shared/creator-profile';
import {useLibrary} from '../library';
import {studioService} from './service';
import {prompterPixelsPerSecond} from './prompter-pace';

// Capture remains a full-screen native viewfinder; controls never enter the MP4.
const ink = '#101012', white = '#fefdff', red = '#f34361';
function Control({ label, children, onPress, disabled = false, selected = false }: {
  label: string; children: ReactNode; onPress: () => void; disabled?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.control, selected && s.selected, (disabled || pressed) && s.dimmed]}>
    {children}
  </Pressable>;
}
export function Recorder({ owner, project, shot, close, saved, previous, next, position, total }: {
  owner: string; project: string; shot: Shot; close: () => void; saved: () => void;
  previous?: () => void; next?: () => void; position: number; total: number;
}) {
  const [facing, setFacing] = useState('front');
  const [recording, setRecording] = useState(false);
  const [state, setState] = useState('loading');
  const [font, setFont] = useState(27);
  const [speed, setSpeed] = useState(24);
  const [localPace,setLocalPace]=useState<VoiceSummary|null>(null);
  const [usePace,setUsePace]=useState(true);
  const [textHeight,setTextHeight]=useState(0);
  const {data:creator}=useLibrary();
  let cloudPace:VoiceSummary|null=null;
  try{cloudPace=readProfile(creator??{}).voiceCalibration??null;}catch{/* Old/incompatible profile never blocks camera or manual speed. */}
  const pace=localPace??cloudPace;
  const pixelsPerSecond=usePace&&pace?prompterPixelsPerSecond(pace.suggestedWpm,spokenWords(shot.spoken??'').length,textHeight):speed;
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
  const [voiceNote, setVoiceNote] = useState('');
  const [readingHeight, setReadingHeight] = useState(0);
  const [matchedWords, setMatchedWords] = useState(0);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0), contentHeight = useRef(0), viewport = useRef(0);
  const script = useRef<string[]>([]), follow = useRef(followStart()), targetOffset = useRef(0);
  const maxOffset = () => Math.max(0, contentHeight.current - viewport.current);
  const resetPrompt = () => { follow.current = followStart(); setMatchedWords(0); targetOffset.current = 0; offset.current = 0; scroll.current?.scrollTo({ y: 0, animated: false }); };
  useEffect(() => {
    if (!playing || !prompt) return;
    const timer = setInterval(() => {
      if (voiceState === 'listening') {
        const delta = targetOffset.current - offset.current;
        if (Math.abs(delta) > 1) {
          offset.current += Math.sign(delta) * Math.min(Math.abs(delta), Math.max(24,pixelsPerSecond) / 20);
          scroll.current?.scrollTo({ y: offset.current, animated: false });
        }
        return;
      }
      offset.current = Math.min(maxOffset(), offset.current + pixelsPerSecond / 20);
      scroll.current?.scrollTo({ y: offset.current, animated: false });
      if (offset.current >= maxOffset()) setPlaying(false);
    }, 50);
    return () => clearInterval(timer);
  }, [playing, pixelsPerSecond, prompt, voiceState]);
  useEffect(() => {
    if (countdown === null) return;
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
    script.current = spokenWords(shot.spoken ?? '');
    targetOffset.current = 0;
    setVoiceState('idle'); setVoiceNote('');
  }, [shot.id, shot.spoken]);
  const busy = recording || state === 'recording' || state === 'finishing' || countdown !== null;
  const ready = state === 'ready' || state === 'saved';
  const recordLabel = recording ? 'Stop recording' : countdown !== null ? 'Cancel countdown' : 'Record take';
  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  function toggleRecording() {
    if (recording) { setRecording(false); setPlaying(false); setState('finishing'); }
    else if (countdown !== null) setCountdown(null);
    else { resetPrompt(); setElapsed(0); setMessage(''); if (useCountdown) setCountdown(3); else setRecording(true); }
  }
  return <View style={s.screen}>
    <StudioCamera style={StyleSheet.absoluteFill} ownerId={owner} projectId={project} shotId={shot.id}
      facing={facing} recording={recording} voiceFollow={state === 'recording' && prompt} onState={(e) => {
        const { state: value, message: detail } = e.nativeEvent;
        setState(value); setMessage(detail || '');
        if (value === 'recording') { setElapsed(0); setPlaying(prompt); setVoiceState(prompt ? 'listening' : 'idle'); setVoiceNote(''); }
        if (value === 'saved') { setRecording(false); setPlaying(false); setVoiceState('idle'); analytics.capture(owner, { event: 'mobile_recording_saved' }); saved(); }
        if (value === 'error') { setCountdown(null); setRecording(false); setPlaying(false); setVoiceState('idle'); }
      }} onVoice={(e) => {
        const { transcript, final, error } = e.nativeEvent;
        if (error) { setVoiceState('error'); setVoiceNote(error); return; }
        follow.current = followSpeech(follow.current, script.current, transcript, final);
        if (!transcript) return;
        setMatchedWords(follow.current.at);
        targetOffset.current = Math.max(targetOffset.current, followTarget(follow.current.at, script.current.length, contentHeight.current, viewport.current, true));
      }} />
    <View pointerEvents="box-none" style={[s.overlay, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={s.header}>
        <Control label="Back to shots" disabled={busy} onPress={close}><Icon name="xmark" fallback="×" tint={white} size={22}/></Control>
        <View style={s.heading}>
          <Text numberOfLines={1} style={s.title}>{shot.label}</Text>
          <Text style={s.small}>{position} / {total} shots</Text>
        </View>
        <View style={s.badge} accessibilityLiveRegion="polite">
          {state === 'recording' && <View style={s.dot} />}
          <Text style={s.clock}>{state === 'recording' ? time : state === 'saved' ? 'Saved' : ready ? 'Ready' : state === 'error' ? 'Unavailable' : '0:00'}</Text>
        </View>
      </View>
      {/* Stable status text is accessible and keeps the existing acceptance selectors. */}
      <Text accessibilityLiveRegion="polite" style={s.status}>{shot.label} · {state}</Text>
      <View style={s.middle} pointerEvents="box-none">
        <View style={s.promptColumn} pointerEvents="box-none">
          {prompt && <View style={[s.prompt, { height: Math.min(260, height * 0.31) }]}>
            <View style={s.promptHeading}>
              <Text style={s.eyebrow}>Teleprompter</Text>
              {voiceState === 'listening' && <Text accessibilityLiveRegion="polite" style={s.listening}>{playing ? (matchedWords ? '● Following' : '● Listening') : '● Ready'}</Text>}
              <Control label={playing ? 'Pause prompter' : 'Play prompter'} selected={playing} onPress={() => setPlaying(!playing)}>
                <Icon name={playing?'pause.fill':'play.fill'} fallback={playing?'Ⅱ':'▷'} size={18} tint={white}/>
              </Control>
            </View>
            <View style={{flex:1}}>
            <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{paddingTop:readingHeight*0.3,paddingBottom:readingHeight*0.7}} showsVerticalScrollIndicator={false}
              onLayout={e => { viewport.current = e.nativeEvent.layout.height; setReadingHeight(viewport.current); }}
              onContentSizeChange={(_, h) => { contentHeight.current = h; }}
              onScroll={e => { offset.current = e.nativeEvent.contentOffset.y; }}
              scrollEventThrottle={50} onScrollBeginDrag={() => setPlaying(false)}>
              <Text onLayout={e=>setTextHeight(e.nativeEvent.layout.height)} style={[s.words, { fontSize: font, lineHeight: font * 1.3 }]}>
                {shot.spoken === null ? 'Add spoken words in the shot editor.' : shot.spoken || 'Silent beat — no spoken words.'}
              </Text>
            </ScrollView>
            <View pointerEvents="none" style={[s.readingGuide,{top:readingHeight*0.3}]}/>
            </View>
            <Text numberOfLines={3} style={s.hint}>{voiceState === 'listening'
              ? (playing ? `${matchedWords} / ${script.current.length} words · drag pauses · ▷ resumes` : 'Tap ▷ to follow your voice, or drag to read')
              : voiceState === 'error' ? voiceNote : 'Viewfinder only · not exported · drag to read'}</Text>
          </View>}
        </View>
        <View style={s.rail}>
          <Control label={facing === 'front' ? 'Use rear camera' : 'Use front camera'} disabled={busy}
            onPress={() => { setState('loading'); setFacing(facing === 'front' ? 'back' : 'front'); }}>
            <Icon name="arrow.triangle.2.circlepath.camera" fallback="↻" size={24} tint={white}/><Text style={s.railLabel}>Flip</Text>
          </Control>
          <Control label={prompt ? 'Hide prompter' : 'Show prompter'} selected={prompt}
            onPress={() => { setPrompt(!prompt); setPlaying(false); }}>
            <Text style={s.typeSymbol}>Aa</Text><Text style={s.railLabel}>Prompt</Text>
          </Control>
          <Control label="Prompter settings" selected={settings} onPress={() => setSettings(!settings)}>
            <Icon name="slider.horizontal.3" fallback="≡" size={23} tint={white}/><Text style={s.railLabel}>Adjust</Text>
          </Control>
        </View>
      </View>
      <View style={{ flex: 1 }} pointerEvents="none" />
      {countdown !== null && <View pointerEvents="none" style={s.countdown}>
        <Text accessibilityLiveRegion="polite" style={s.countNumber}>{countdown}</Text>
      </View>}
      <View style={s.bottom}>
        {(state==='loading'||state==='finishing')&&<View style={{flexDirection:'row',gap:10,alignItems:'center'}} accessibilityLiveRegion="polite" accessibilityState={{busy:true}}>
          <ActivityIndicator color={white}/><Text style={s.message}>{state==='loading'?'Preparing camera…':'Saving your take…'}</Text>
        </View>}
        {!!message && <Text accessibilityRole={state === 'error' ? 'alert' : undefined} style={s.message}>{message}</Text>}
        {state === 'error' && <Control label="Open permission settings" onPress={() => void Linking.openSettings()}>
          <Text style={s.label}>Permission settings</Text>
        </Control>}
        {settings && <View style={s.settings}>
          <Control label={`Speed ${speed}`} onPress={() => {setUsePace(false);setSpeed(speed >= 60 ? 12 : speed + 12);}}>
            <Text style={s.label}>Speed {speed}</Text><Text style={s.hint}>Manual px / sec</Text>
          </Control>
          {pace&&<Control label={`Use estimated pace ${pace.suggestedWpm} WPM`} selected={usePace} onPress={()=>setUsePace(!usePace)}>
            <Text style={s.label}>{pace.suggestedWpm} WPM</Text><Text style={s.hint}>{usePace?'Estimate on':'Use estimate'}</Text>
          </Control>}
          <Control label={`Text ${font}`} onPress={() => setFont(font >= 39 ? 21 : font + 6)}>
            <Text style={s.label}>Text {font}</Text><Text style={s.hint}>Tap to resize</Text>
          </Control>
          <Control label={useCountdown ? 'Countdown on' : 'Countdown off'} disabled={busy}
            onPress={() => setUseCountdown(!useCountdown)}>
            <Text style={s.label}>{useCountdown ? '3s timer' : 'No timer'}</Text><Text style={s.hint}>Before a take</Text>
          </Control>
        </View>}
        {!busy && !!shot.visual && <Text numberOfLines={2} style={s.direction}>{shot.visual}</Text>}
        <View style={s.captureRow}>
          <Control label="Previous beat" disabled={busy || !previous} onPress={() => previous?.()}>
            <Icon name="chevron.left" fallback="‹" size={22} tint={white}/><Text style={s.railLabel}>Previous</Text>
          </Control>
          <Pressable accessibilityRole="button" accessibilityLabel={recordLabel}
            accessibilityHint={recording ? 'Saves this take into your shot.' : 'Records this shot with microphone audio.'}
            accessibilityState={{ disabled: state === 'finishing' || (!ready && !busy) }}
            disabled={state === 'finishing' || (!ready && !busy)} onPress={toggleRecording}
            style={({ pressed }) => [s.recordRing, (!ready && !busy || state === 'finishing' || pressed) && s.dimmed]}>
            <View style={[s.recordCore, recording && s.stopCore]} />
          </Pressable>
          <Control label="Next beat" disabled={busy || !next} onPress={() => next?.()}>
            <Icon name="chevron.right" fallback="›" size={22} tint={white}/><Text style={s.railLabel}>Next</Text>
          </Control>
        </View>
        <Text style={s.captureLabel}>{recording ? 'Tap to stop' : countdown !== null ? 'Tap to cancel' : state === 'finishing' ? 'Saving take…' : state === 'error' ? 'Camera unavailable' : 'Tap to record'}</Text>
        <Text style={s.footer}>Studio · {facing === 'front' ? 'Front preview mirrored' : 'Rear camera'}</Text>
      </View>
    </View>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ink },
  overlay: { flex: 1, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  control: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  selected: { backgroundColor: 'rgba(254,253,255,0.16)' },
  dimmed: { opacity: 0.4 },
  close: { color: white, fontSize: 34, lineHeight: 38 },
  heading: { flex: 1 },
  title: { color: white, fontSize: 17, fontWeight: '700', textShadowColor: ink, textShadowRadius: 4 },
  small: { color: white, opacity: 0.8, fontSize: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 20, backgroundColor: 'rgba(16,16,18,0.65)', padding: 10 },
  clock: { color: white, fontSize: 13, fontFamily: face.monoStrong },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: red },
  status: { color: white, fontSize: 11, marginLeft: 60, marginTop: 2, opacity: 0.8, textShadowColor: ink, textShadowRadius: 4 },
  middle: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 },
  promptColumn: { flex: 1 },
  prompt: { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 8, padding: 12, gap: 8 },
  readingGuide: {position:'absolute',left:-6,width:3,height:28,backgroundColor:white,borderRadius:2},
  promptHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: white, opacity: 0.8, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' },
  play: { color: white, fontSize: 24 },
  listening: { color: '#8ef0c8', fontSize: 11, fontWeight: '700' },
  words: { color: white, fontWeight: '600', textShadowColor:'#000', textShadowRadius:3, textShadowOffset:{width:0,height:1} },
  hint: { color: white, opacity: 0.75, fontSize: 10, textAlign: 'center' },
  rail: { gap: 8, backgroundColor: 'rgba(16,16,18,0.45)', borderRadius: 14, paddingVertical: 6 },
  symbol: { color: white, fontSize: 31, lineHeight: 32 },
  typeSymbol: { color: white, fontSize: 21, fontWeight: '600', lineHeight: 32 },
  railLabel: { color: white, fontSize: 10 },
  bottom: { gap: 8, paddingBottom: 4 },
  message: { color: white, fontSize: 13, lineHeight: 18, padding: 12, borderRadius: 14, backgroundColor: 'rgba(16,16,18,0.8)' },
  settings: { flexDirection: 'row', justifyContent: 'space-around', backgroundColor: 'rgba(16,16,18,0.8)', borderRadius: 20, padding: 5 },
  label: { color: white, fontSize: 13, fontWeight: '600' },
  direction: { color: white, fontSize: 13, lineHeight: 19, textAlign: 'center', backgroundColor: 'rgba(16,16,18,0.65)', borderRadius: 12, padding: 8 },
  captureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', minHeight: 92 },
  recordRing: { width: 86, height: 86, borderRadius: 43, borderColor: white, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  recordCore: { width: 68, height: 68, borderRadius: 34, backgroundColor: red },
  stopCore: { width: 32, height: 32, borderRadius: 8 },
  captureLabel: { color: white, fontSize: 12, textAlign: 'center' },
  footer: { color: white, opacity: 0.7, fontSize: 11, textAlign: 'center', marginTop: 6 },
  countdown: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  countNumber: { color: white, fontSize: 96, fontWeight: '700', textShadowColor: ink, textShadowRadius: 14 },
});
