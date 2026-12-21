import { useState, useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { LynxrGuy } from './LynxrGuy';
import { light, dark, fixed, mesh, transparent } from './theme';
import { beats, delayFor, destinations, isCamera, isPink, screens, stopTake, toggle } from './flow';

const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 };
const middle: ViewStyle = { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 14 };
const stack: ViewStyle = { gap: 12 };
const chips: ViewStyle = { ...row, flexWrap: 'wrap', justifyContent: 'flex-start' };
const headings = [
  'creating',
  'content',
  'REPLACED',
  'by',
  'SCROLLING',
  'blank pages',
  'remember why\nwe started',
  '✦',
];
const topics = ['skincare', 'fitness', 'food', 'tech', 'fashion', 'home', 'pets', 'finance', 'gaming', 'travel'];
const swatches = [light.gum, light.ember, light.star, light.sky];
const sounds = ['espresso · sped up', 'crowd cheer', 'oh she ate', 'none'];

function Mesh({ state, reduce }: { state: keyof typeof mesh; reduce: boolean }) {
  const fade = useRef(new Animated.Value(1)).current;
  const [last, setLast] = useState(state);
  useEffect(() => {
    if (reduce) {
      fade.setValue(1);
      setLast(state);
      return;
    }
    fade.setValue(0);
    const animation = Animated.timing(fade, { toValue: 1, duration: 600, useNativeDriver: true });
    animation.start(({ finished }) => {
      if (finished) setLast(state);
    });
    return () => animation.stop();
  }, [state, reduce, fade]);
  const layer = (key: keyof typeof mesh): ViewStyle => ({
    position: 'absolute',
    inset: 0,
    backgroundColor: light.bg,
    backgroundImage: mesh[key]
      .map(
        (c, j) =>
          `radial-gradient(ellipse 60% 50% at ${['0% 0%', '0% 55%', '100% 30%', '100% 100%'][j]}, ${c}, transparent 70%)`,
      )
      .join(', '),
  });
  return (
    <>
      <View pointerEvents="none" style={layer(last)} />
      <Animated.View pointerEvents="none" style={[layer(state), { opacity: fade }]} />
    </>
  );
}

// The internal preview never accepts a real credential or calls Studio, Auth or publishing.
export function DesignPreview({ exit }: { exit: () => void }) {
  const [font] = useFonts({ Anton: require('../../assets/fonts/Anton.ttf') });
  const [page, setPage] = useState(1),
    [menu, setMenu] = useState(false),
    [night, setNight] = useState(false);
  const [hold, setHold] = useState(false),
    [reduce, setReduce] = useState(true);
  const [name, setName] = useState('glowynectarine'),
    [brand, setBrand] = useState('glow recipe');
  const [goal, setGoal] = useState(4),
    [picked, setPicked] = useState(['skincare', 'fashion']);
  const [take, setTake] = useState(2),
    [scene, setScene] = useState(0),
    [sample, setSample] = useState(0);
  const [targets, setTargets] = useState(destinations.slice(0, 2)),
    [captions, setCaptions] = useState(true);
  const [sticker, setSticker] = useState(true),
    [sound, setSound] = useState(0);
  const [script, setScript] = useState<string[]>(beats.map((b) => b[1]));
  const [title, setTitle] = useState('dry patch fix grwm');
  const [caption, setCaption] = useState('i was today years old 😭 dry patch gone in 2 days #skincare');
  const [seconds, setSeconds] = useState(0);
  const { width, height } = useWindowDimensions();
  const compact = height < 760;
  const n = page,
    camera = isCamera(n),
    pink = isPink(n),
    flash = n === 3;
  const t = night ? dark : light,
    bg = pink ? t.gum : camera ? fixed.lens : flash ? t.ink : t.bg;
  const ink = pink ? t.ink : flash || camera ? fixed.white : t.text;
  const accents = t.neonOnLight;
  const surface =
    n === 40
      ? 'celebration'
      : n === 29
        ? 'script'
        : n >= 26 && n <= 28
          ? 'generating'
          : n >= 34 && n <= 38
            ? 'recording'
            : 'default';
  function go(next: number, pause = false) {
    setMenu(false);
    setHold(pause);
    setSeconds(0);
    if (next === 36 && n !== 36) setScene(2);
    else if ([29, 30, 33, 37, 38].includes(next)) setScene(0);
    setPage(next);
  }
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (active) setReduce(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  useEffect(() => {
    const delay = delayFor(page);
    if (!delay || menu || hold || reduce) return;
    const id = setTimeout(() => go(page + 1), delay);
    return () => clearTimeout(id);
  }, [page, menu, hold, reduce]);
  useEffect(() => {
    if (menu || !(n === 33 || n === 36)) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [n, menu, scene]);
  const label = (s: string, size = 16, color = ink, bold = false) => (
    <Text style={{ color, fontSize: size, fontWeight: bold ? '800' : '500', textAlign: 'center', flexShrink: 1 }}>
      {s}
    </Text>
  );
  const big = (s: string, size = 94, color = ink) => (
    <Text
      adjustsFontSizeToFit
      numberOfLines={s.split('\n').length}
      style={{
        fontFamily: font ? 'Anton' : undefined,
        fontWeight: font ? 'normal' : '900',
        fontSize: size,
        lineHeight: size * 1.08,
        textAlign: 'center',
        color,
        width: '100%',
      }}
    >
      {s}
    </Text>
  );
  function button(text: string, action: number | (() => void), fill = t.gum, fg = t.ink, style: ViewStyle = {}) {
    return (
      <Pressable
        key={text}
        accessibilityRole="button"
        onPress={() => (typeof action === 'number' ? go(action) : action())}
        style={({ pressed }) => ({
          minHeight: 48,
          paddingVertical: 10,
          paddingHorizontal: 15,
          borderRadius: 40,
          backgroundColor: fill,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: pressed ? 0.68 : 1,
          ...style,
        })}
      >
        {label(text, 16, fg, true)}
      </Pressable>
    );
  }
  const chip = (s: string, fn: () => void, on = false) =>
    button(s, fn, on ? t.gum : t.chip, on ? t.ink : t.chipText, { minHeight: 44, paddingHorizontal: 13 });
  const heading = (s: string, hint = '') => (
    <View style={{ gap: 6, marginBottom: 10 }}>
      <Text style={{ fontSize: 27, fontWeight: '800', letterSpacing: -1, color: ink }}>{s}</Text>
      {!!hint && <Text style={{ color: ink, fontSize: 15 }}>{hint}</Text>}
    </View>
  );
  const field = (v: string, set: (s: string) => void, description: string) => (
    <TextInput
      accessibilityLabel={description}
      value={v}
      onChangeText={set}
      autoComplete="off"
      maxLength={90}
      multiline
      style={{
        fontSize: 18,
        padding: 16,
        minHeight: 58,
        backgroundColor: t.field,
        color: t.text,
        borderRadius: 18,
      }}
    />
  );
  const next = (i: number) => (
    <View style={{ marginTop: 'auto', alignSelf: 'flex-end' }}>
      {button('›', i, t.gum, t.ink, { width: 56, height: 56 })}
    </View>
  );
  const center = (children: ReactNode) => <View style={middle}>{children}</View>;
  const tap = (children: ReactNode, i = n + 1) => (
    <Pressable accessibilityRole="button" accessibilityLabel="Continue" onPress={() => go(i)} style={middle}>
      {children}
    </Pressable>
  );
  const tile = (j: number, h: number, txt = '', w = 80) => (
    <View
      style={{
        width: w,
        height: h,
        padding: 8,
        justifyContent: 'flex-end',
        borderRadius: 16,
        backgroundColor: swatches[j],
        backgroundImage: `linear-gradient(165deg, ${swatches[j]}, ${fixed.night})`,
      }}
    >
      {label(txt, 13, fixed.white)}
    </View>
  );
  const card: ViewStyle = {
    backgroundColor: t.card,
    borderRadius: 18,
    padding: 14,
    boxShadow: '0px 2px 10px ' + fixed.subtle,
  };
  const edit = (title: string, v: string, set: (value: string) => void) =>
    Alert.prompt(
      title,
      undefined,
      (value) => {
        if (value.trim()) set(value.trim().slice(0, 100));
      },
      'plain-text',
      v,
    );
  const editLine = (j: number) =>
    edit(beats[j][0], script[j], (v) => setScript(script.map((s, k) => (j === k ? v : s))));
  const sheet = (content: ReactNode) => (
    <View
      style={{
        ...stack,
        marginTop: 'auto',
        backgroundColor: t.sheet,
        padding: 20,
        marginHorizontal: -24,
        marginBottom: -12,
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        boxShadow: '0px -10px 40px ' + fixed.shade,
      }}
    >
      {content}
    </View>
  );
  const choices = (items: string[], select: (j: number) => void) =>
    Alert.alert('choose one', undefined, [
      ...items.map((text, j) => ({ text, onPress: () => select(j) })),
      { text: 'cancel', style: 'cancel' },
    ]);
  const tabs = (
    <View style={{ ...row, marginTop: 'auto' }}>
      {button('▤  videos', 42, transparent, t.text)}
      {button('＋', 24, t.gum, t.ink, { height: 62, width: 62 })}
      {button('me', 43, transparent, t.text)}
    </View>
  );
  function render() {
    if (n >= 2 && n <= 9) {
      const word = headings[n - 2];
      return tap(
        n === 4 || n === 6
          ? big(word, n === 4 ? 85 : 110, n === 4 ? t.ember : ink)
          : label(
              word,
              n === 9 ? 66 : 34,
              n === 3 ? ink : n === 5 ? t.ember : n === 9 ? t.star : accents,
              n === 3,
            ),
      );
    }
    if (camera) {
      const j = n === 35 ? 1 : n === 36 ? scene : 0;
      const recording = n === 33 || n === 36;
      const record = () => {
        if (!recording) return go(n === 22 ? 23 : n === 35 ? 36 : 33);
        const result = stopTake(n, scene);
        setScene(result.scene);
        go(result.page);
      };
      return (
        <>
          <View style={{ padding: 16, backgroundColor: fixed.prompt, borderRadius: 16 }}>
            {label(script[j], 20, ink, true)}
          </View>
          {n !== 22 && (
            <View style={row}>
              {swatches.map((c, k) => (
                <View
                  key={c}
                  style={{
                    flex: 1,
                    height: 4,
                    backgroundColor: k <= j ? c : fixed.white,
                    opacity: k <= j ? 1 : 0.25,
                  }}
                />
              ))}
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Advance camera simulation"
            style={middle}
            onPress={() => (n >= 30 && n <= 32 ? go(n + 1) : record())}
          >
            <View
              style={{
                width: 104,
                height: 108,
                borderWidth: 3,
                borderStyle: 'dashed',
                borderRadius: j ? 16 : 54,
                borderColor: fixed.glow,
              }}
            />
            <View
              style={{
                width: 176,
                height: 105,
                borderWidth: 3,
                borderStyle: 'dashed',
                borderTopLeftRadius: 95,
                borderTopRightRadius: 95,
                borderColor: fixed.glow,
                borderBottomColor: transparent,
              }}
            />
            {n >= 30 && n <= 32 && (
              <View style={{ position: 'absolute', width: '100%' }}>{big(String(33 - n), 145)}</View>
            )}
          </Pressable>
          {n === 35 && button('next · show the dry patch, close up', 36, t.ember)}
          {label(
            recording
              ? '● ' +
                  Math.floor(seconds / 60) +
                  ':' +
                  String(seconds % 60).padStart(2, '0') +
                  ' · scene ' +
                  (j + 1) +
                  ' of 4'
              : n === 22
                ? 'tap anywhere to film'
                : 'simulated camera',
            13,
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop take' : 'Record take'}
            onPress={record}
            style={{
              width: 82,
              height: 82,
              alignSelf: 'center',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 4,
              borderColor: fixed.white,
              borderRadius: 42,
            }}
          >
            <View
              style={{
                width: recording ? 34 : 62,
                aspectRatio: 1,
                borderRadius: recording ? 8 : 32,
                backgroundColor: n === 22 ? t.gum : t.ember,
              }}
            />
          </Pressable>
        </>
      );
    }
    switch (n) {
      case 1:
        return (
          <>
            {center(
              <>
                <LynxrGuy mood="sleep" />
                {label('are you ready?', 28, accents, true)}
              </>,
            )}
            {label('⚠  flash warning   ·   simulated preview', 13)}
            {button('tap to continue', 2, t.tint, t.text)}
          </>
        );
      case 10:
      case 11:
        return (
          <>
            {tap(
              big(
                n === 10 ? 'LESS\nSCROLL\nMORE\nPOST' : 'LESS\nGUESS\nMORE\nFILM',
                Math.min(108, height * 0.124),
              ),
              n === 10 ? 11 : 10,
            )}
            {label('lynxr is early access', 14)}
            {button('continue with apple', 15, t.ink, fixed.white)}
            {button('use email', 12, fixed.white)}
          </>
        );
      case 12:
        return (
          <>
            {heading('what’s your email?', 'example only · no email will be sent')}
            {button('creator@example.com', 13, t.field, t.text)}
            {next(13)}
          </>
        );
      case 13:
        return (
          <>
            {heading('check your email', 'tap the sample code to continue')}
            <Pressable onPress={() => go(14)} style={row}>
              {'482156'.split('').map((v) => (
                <View
                  key={v}
                  style={{
                    ...card,
                    backgroundColor: t.field,
                    padding: 0,
                    flex: 1,
                    height: 62,
                    justifyContent: 'center',
                  }}
                >
                  {label(v, 24, ink, true)}
                </View>
              ))}
            </Pressable>
            {next(14)}
          </>
        );
      case 14:
        return (
          <>
            {heading('what should we call you?')}
            {field(name, setName, 'display name')}
            {next(15)}
          </>
        );
      case 15:
        return tap(
          <>
            <LynxrGuy />
            {label('hola ' + name + ' 🖖', 26, ink, true)}
            {label('3 quick ones, then you film something', 14)}
          </>,
        );
      case 16:
        return (
          <>
            {label('1 of 3', 13)}
            {heading('what do you make?', 'pick up to 3')}
            <View style={chips}>
              {topics.map((s) => chip(s, () => setPicked(toggle(picked, s, 3)), picked.includes(s)))}
            </View>
            {label(picked.join(' + '), 16, accents)}
            {next(17)}
          </>
        );
      case 17:
        return (
          <>
            {label('2 of 3', 13)}
            {heading('how many posts a week?', 'this is your streak goal.')}
            {center(
              <>
                <View style={row}>
                  {chip('−', () => setGoal(Math.max(1, goal - 1)))}
                  <View style={{ width: 164 }}>{big(String(goal), 156, accents)}</View>
                  {chip('+', () => setGoal(Math.min(14, goal + 1)))}
                </View>
                {label(goal + ' a week · consistent era', 16, accents)}
              </>,
            )}
            {next(18)}
          </>
        );
      case 18:
        return (
          <>
            {label('3 of 3', 13)}
            {heading('working with a brand rn?', 'we’ll write in their voice. add more later')}
            {field(brand, setBrand, 'brand')}
            <View style={{ ...row, marginTop: 'auto' }}>
              {button(
                'not yet, skip',
                () => {
                  setBrand('');
                  go(19);
                },
                transparent,
                t.text,
              )}
              {button('›', 19)}
            </View>
          </>
        );
      case 19:
      case 20:
        return (
          <>
            {label('how lynxr works', 14)}
            {label('start from a video\nthat already hit', 26, ink, true)}
            {center(
              <Pressable
                onPress={() => go(n + 1)}
                style={{
                  width: 188,
                  height: compact ? 218 : 274,
                  borderRadius: 24,
                  borderWidth: 2,
                  borderStyle: n === 19 ? 'dashed' : 'solid',
                  borderColor: n === 19 ? t.dashed : t.gum,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {n === 19 ? label('tap a clip', 14) : tile(sample, compact ? 202 : 258, '▶  ref', 172)}
              </Pressable>,
            )}
            <View style={{ ...row, justifyContent: 'center' }}>
              {[0, 1, 3].map((v, k) =>
                n === 20 && sample === v ? null : (
                  <Pressable
                    key={v}
                    style={{ transform: [{ rotate: (k - 1) * 9 + 'deg' }] }}
                    onPress={() => {
                      setSample(v);
                      go(20);
                    }}
                  >
                    {tile(v, 116, ['▶ 2.1M', '▶ 890K', '▶ 1.4M'][k])}
                  </Pressable>
                ),
              )}
            </View>
          </>
        );
      case 21:
        return (
          <>
            {label('how lynxr works', 14)}
            {label('we break it into beats,\nwritten for you', 25, ink, true)}
            {beats.map(([s], j) => (
              <View
                key={s}
                style={{
                  padding: 13,
                  borderRadius: 15,
                  backgroundColor: swatches[j],
                  transform: [{ rotate: j % 2 ? '2deg' : '-2deg' }],
                }}
              >
                {label(s, 12, t.ink)}
                {label(script[j], 15, t.ink, true)}
              </View>
            ))}
            {button('next', 22, t.tint, t.text, { marginTop: 'auto' })}
          </>
        );
      case 23:
        return (
          <>
            {center(
              <>
                {big('DAY 1', 128)}
                <LynxrGuy />
                {label('that’s the whole thing', 24, ink, true)}
                {label('1 of ' + goal + ' this week. now your real one', 14)}
              </>,
            )}
            {button('paste my first link', 24, t.ink, fixed.white)}
          </>
        );
      case 24:
      case 25:
        return (
          <>
            {heading('your videos', '1 of ' + goal + ' this week')}
            {sheet(
              <>
                <LynxrGuy size={68} />
                {heading('what are we making?')}
                {n === 24
                  ? button('use example tiktok link', 25, t.field, t.text)
                  : button(title + '  ·  go →', 26)}
                {label('or start from', 13)}
                <View style={chips}>
                  {['trending', 'formats', 'my own'].map((s, j) =>
                    button(
                      s,
                      () => {
                        setTitle(['dry patch fix grwm', 'get ready with me', 'my own video'][j]);
                        go(26);
                      },
                      swatches[j],
                    ),
                  )}
                </View>
                {chip('for ' + (brand || 'myself') + ' ⌄', () => edit('brand', brand, setBrand))}
              </>,
            )}
          </>
        );
      case 26:
      case 27:
      case 28:
        return tap(
          <>
            <LynxrGuy size={124} mood={n === 26 ? 'curious' : n === 27 ? 'happy' : 'sleep'} />
            {['watching it', 'finding the hook', 'writing it for ' + (brand || name)].map((s, j) => (
              <View key={j} style={{ opacity: j > n - 26 ? 0.45 : 1 }}>
                {label((j < n - 26 ? '✓   ' : j === n - 26 ? '●   ' : '○   ') + s, 17, ink, true)}
              </View>
            ))}
          </>,
        );
      case 29:
        return (
          <>
            <View style={row}>
              {tile(sample, 88, '▶ ref', 64)}
              <View style={{ flex: 1 }}>
                {label(title, 20, ink, true)}
                {label('4 scenes · ~13s · low edit', 14, accents)}
              </View>
            </View>
            {beats.map(([s], j) => (
              <Pressable
                key={s}
                onPress={() => editLine(j)}
                style={{ ...row, ...card, borderLeftWidth: 4, borderColor: swatches[j] }}
              >
                {label(String(j + 1), 26, swatches[j], true)}
                <View style={{ flex: 1 }}>
                  {label(s, 12)}
                  {label(script[j], 15, ink, true)}
                </View>
              </Pressable>
            ))}
            <View style={{ ...row, marginTop: 'auto' }}>
              {chip('♫ sounds', () => choices(sounds, setSound))}
              {button('film scene 1 →', 30)}
            </View>
          </>
        );
      case 34:
        return (
          <>
            {heading('pick your hook', '3 takes, tap the one that slaps')}
            <View style={{ ...row, gap: 4 }}>
              {[1, 2, 3].map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setTake(k)}
                  style={{
                    borderRadius: 19,
                    padding: 2,
                    borderWidth: 3,
                    borderColor: take === k ? t.gum : transparent,
                    opacity: take === k ? 1 : 0.68,
                  }}
                >
                  {tile(0, 170, 'take ' + k, Math.floor((width - 90) / 3))}
                </Pressable>
              ))}
            </View>
            <LynxrGuy size={82} />
            {label('take ' + take + ' > the rest', 16)}
            {button('use take ' + take + ' →', 35, t.gum, t.ink, { marginTop: 'auto' })}
          </>
        );
      case 37:
        return tap(
          <>
            <View style={row}>
              {swatches.map((s, j) => (
                <View key={s}>{tile(j, 108, '', 56)}</View>
              ))}
            </View>
            <LynxrGuy />
            {label('all 4 scenes done', 26, ink, true)}
            {label('stitching it together…')}
          </>,
        );
      case 38:
        return (
          <>
            {label('edit', 14)}
            <Pressable style={{ alignSelf: 'center' }} onPress={() => setScene((scene + 1) % 4)}>
              {tile(scene, compact ? 210 : 315, captions ? script[scene] : '', 195)}
              {sticker && (
                <View
                  style={{
                    position: 'absolute',
                    top: 14,
                    right: 12,
                    padding: 8,
                    borderRadius: 9,
                    backgroundColor: t.star,
                    transform: [{ rotate: '7deg' }],
                  }}
                >
                  {label('wait for it', 13, t.ink, true)}
                </View>
              )}
            </Pressable>
            <View style={row}>
              {swatches.map((s, j) =>
                button(String(j + 1), () => setScene(j), s, t.ink, {
                  flex: 1,
                  opacity: j === scene ? 1 : 0.58,
                  borderRadius: 8,
                }),
              )}
            </View>
            {chip('♫ ' + sounds[sound], () => choices(sounds, setSound))}
            <View style={chips}>
              {chip('captions', () => setCaptions(!captions), captions)}
              {chip('stickers', () => setSticker(!sticker), sticker)}
              {chip('text', () => editLine(scene))}
            </View>
            {button('looks good →', 39, t.gum, t.ink, { marginTop: 'auto' })}
          </>
        );
      case 39:
        return sheet(
          <>
            {heading('where’s it going?', 'simulation only. nothing will be shared.')}
            {destinations.map((s) =>
              chip(
                s + (targets.includes(s) ? '   ✓' : ''),
                () => setTargets(toggle(targets, s)),
                targets.includes(s),
              ),
            )}
            {field(caption, setCaption, 'post caption')}
            {button(targets.length ? 'post to ' + targets.length + ' →' : 'choose a destination', () => {
              if (targets.length) go(40);
            })}
          </>,
        );
      case 40:
        return (
          <>
            {center(
              <>
                <View style={{ ...row }}>
                  {label('♫ ' + sounds[sound])}
                  <LynxrGuy size={64} />
                </View>
                <View
                  style={{
                    padding: 10,
                    paddingBottom: 26,
                    backgroundColor: fixed.white,
                    transform: [{ rotate: '-6deg' }],
                    boxShadow: '0px 5px 20px ' + fixed.shadow,
                  }}
                >
                  {tile(sample, compact ? 155 : 218, '', 158)}
                </View>
                {big('POSTED', 88, accents)}
                {label('2 of ' + goal + ' this week ✦', 18, ink, true)}
                {label(targets.join(' ✓ · ') + ' ✓', 13)}
              </>,
            )}
            {button('next video', 41)}
          </>
        );
      case 41:
        return (
          <>
            {center(
              <>
                <LynxrGuy />
                {label('want a ping when your next script is ready?', 27, ink, true)}
                {label('and when your streak’s about to die. nothing else, promise', 15)}
              </>,
            )}
            {button('yes, ping me', 42)}
            {button('maybe later', 42, transparent, ink)}
          </>
        );
      case 42:
        return (
          <>
            <View style={row}>
              {heading('your videos', '2 of ' + goal + ' this week')}
              {button('3 ✦', 44, transparent, accents)}
            </View>
            {['desk setup', 'serum reaction', title].map((s, j) => (
              <Pressable
                key={j}
                onPress={() => {
                  setTitle(s);
                  go([29, 38, 40][j]);
                }}
                style={{ ...row, ...card }}
              >
                {tile([3, 1, 0][j], 76, '', 60)}
                <View style={{ flex: 1 }}>
                  {label(s, 16, ink, true)}
                  {label(['script ready', 'filmed 4/4', 'posted ✓'][j], 13)}
                </View>
                {label(['film', 'edit', '›'][j], 16, ink, true)}
              </Pressable>
            ))}
            {tabs}
          </>
        );
      case 43:
        return (
          <>
            <LynxrGuy size={76} />
            {label(name, 24, ink, true)}
            {label('3 day streak · 3 videos', 13)}
            {button('my brands   ·   ' + (brand || 'add'), () => edit('brand', brand, setBrand), t.card, ink)}
            {button(
              'weekly goal   ·   ' + goal,
              () =>
                edit('posts per week', String(goal), (v) =>
                  setGoal(Math.min(14, Math.max(1, Math.round(Number(v)) || goal))),
                ),
              t.card,
              ink,
            )}
            {button('plan   ·   free', 44, t.card, ink)}
            {button('go unlimited →', 44)}
            {button('settings   ·   display name', () => edit('name', name, setName), t.card, ink)}
            {tabs}
          </>
        );
      case 44:
        return (
          <>
            {center(
              <>
                <LynxrGuy mood="tired" />
                {label('💫', 38)}
                {label('you used all 3 this week', 26, ink, true)}
                {label('resets monday. go unlimited and keep the streak alive', 15)}
              </>,
            )}
            {button('go unlimited · $20/mo', () => Alert.alert('preview only', 'No purchases are available.'))}
            {button('wait till monday', 42, transparent, ink)}
          </>
        );
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <StatusBar style={camera || flash || (night && !pink) ? 'light' : 'dark'} />
      {camera ? (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `radial-gradient(ellipse at center, ${fixed.center}, ${fixed.lens})`,
          }}
        />
      ) : !night && !pink && !flash && n > 11 ? (
        <Mesh state={surface} reduce={reduce} />
      ) : null}
      {[24, 25, 39].includes(n) && <View style={{ position: 'absolute', inset: 0, backgroundColor: t.scrim }} />}
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ ...row, paddingHorizontal: 14 }}>
          {button('‹', () => go(n === 1 ? 44 : n - 1, true), transparent, ink)}
          {button('preview  ·  ' + n + '/44  ▦', () => setMenu(true), transparent, ink)}
          {button('›', () => go(n === 44 ? 1 : n + 1, true), transparent, ink)}
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView
            key={page}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              paddingHorizontal: 24,
              paddingVertical: 12,
              gap: compact ? 8 : 12,
            }}
          >
            {render()}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <Modal visible={menu} animationType={reduce ? 'none' : 'slide'} onRequestClose={() => setMenu(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, padding: 16, gap: 12 }}>
          <View style={row}>
            {button('resume', () => setMenu(false))}
            {chip(night ? 'light mode' : 'dark mode', () => setNight(!night))}
          </View>
          {label('Design preview only. All actions are simulated.', 14, t.text)}
          <ScrollView contentContainerStyle={{ gap: 6 }}>
            {screens.map((s, j) =>
              button(
                j + 1 + ' · ' + s,
                () => go(j + 1, true),
                n === j + 1 ? t.gum : t.field,
                n === j + 1 ? t.ink : t.text,
              ),
            )}
          </ScrollView>
          {button('exit preview · open lynxr', exit, t.text, t.bg)}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
