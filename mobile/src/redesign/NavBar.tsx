import { useMemo, useRef } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { readProfile } from '../../../shared/creator-profile';
import { haptic } from '../haptics';
import { useLibrary } from '../library';
import { desktop } from '../theme';
import { Icon } from '../ui';
import { Avatar } from './Avatar';
import { bar, Emerge, slots } from './Arrive';
import { Door } from './Door';
import { across, openPage, pages, slideTo, usePage, type Page } from './pages';
import { leaveTool, pages_, tool, filmThis, useTool, type Tool } from './stay';
import { rise } from './tuck';

type Spot = Page | Tool;
const spots: readonly Spot[] = ['home', 'library', 'teleprompter', 'editor', 'profile'];
const names: Record<Spot, string> = { home: 'Home', library: 'Library', teleprompter: 'Teleprompter', editor: 'Editor', profile: 'You, profile and settings' };
/** Home, library, teleprompter, editor and you, one page each. A soft bubble sits on the one you are on and follows the pages when they are swiped. Away from home, lynxr himself sits in front of his door. */
export function NavBar() {
  const page = usePage(), using = useTool(), now: Spot = using ?? page, { width } = useWindowDimensions(), { data } = useLibrary(), { tall } = bar(0);
  const avatar = useMemo(() => { try { return data ? readProfile(data).avatar ?? null : null; } catch { return null; } }, [data]);
  const { wide, edge, each } = slots(width), bubble = Math.min(60, each - 4), router = useRouter(), opened = useRef(0);
  const x = across.interpolate({ inputRange: pages.map((_, i) => width * i), outputRange: pages.map(p => each * spots.indexOf(p)), extrapolate: 'clamp' });
  // His door opens before he is out of the way, and shuts once he is nearly back in front of it.
  const open = Animated.multiply(across.interpolate({ inputRange: [0, width * 0.72, width * 0.96], outputRange: [1, 1, 0], extrapolate: 'clamp' }), tool.interpolate({ inputRange: [0, 0.72, 0.96], outputRange: [1, 1, 0], extrapolate: 'clamp' }));
  // An open door with the light on already says home, so the bubble only comes in for the others.
  const others = across.interpolate({ inputRange: [0, width * 0.6], outputRange: [0, 1], extrapolate: 'clamp' });
  // A script or a video open over the pages: the bubble is on what they are doing to it.
  const last = useRef<Tool>('editor'); if (using) last.current = using;
  const slide = Animated.add(Animated.multiply(x, pages_), Animated.multiply(tool, each * spots.indexOf(last.current)));
  const seen = Animated.add(Animated.multiply(others, pages_), tool);
  const go = (to: Spot) => {
    rise();
    if (to === now && (!using || to === 'teleprompter')) { if (using) filmThis(); return; }
    // Two quick taps leave once.
    if (using && Date.now() - opened.current < 800) return;
    haptic('tick');
    if (using) { opened.current = Date.now(); leaveTool(() => openPage(router, to)); } else slideTo(to);
  };
  // Every picture is drawn about 23 points tall, whatever its own shape, so none of them stands out by its size. Lynxr is a little bigger than they are.
  const picture = (name: Spot, on: boolean) => {
    const tint = on ? desktop.text : desktop.muted;
    if (name === 'home') return <Door open={open} />;
    if (name === 'library') return <Icon name={on ? 'books.vertical.fill' : 'books.vertical'} fallback="▥" size={29} tint={tint} />;
    if (name === 'teleprompter') return <Icon name={on ? 'plus.app.fill' : 'plus.app'} fallback="+" size={26} tint={tint} />;
    if (name === 'editor') return <Icon name="scissors" fallback="✂" size={28} tint={tint} />;
    return avatar ? <Avatar photo={avatar} size={28} /> : <Icon name={on ? 'person.fill' : 'person'} fallback="○" size={26} tint={tint} />;
  };
  return <Emerge style={{ width: wide, height: tall, borderRadius: tall / 2, backgroundColor: desktop.surface, boxShadow: '0px 1px 2px rgba(30, 27, 24, .06), 0px 12px 32px rgba(30, 27, 24, .13)' }}>
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: edge + (each - bubble) / 2, top: 8, width: bubble, height: tall - 16, borderRadius: (tall - 16) / 2, backgroundColor: desktop.surface2, opacity: seen, transform: [{ translateX: slide }] }} />
    <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', paddingHorizontal: edge }}>
      {spots.map(name => <Pressable key={name} accessibilityRole="tab" accessibilityLabel={names[name]} accessibilityState={{ selected: name === now }} onPress={() => go(name)} style={({ pressed }) => ({ flex: 1, height: tall, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>{picture(name, name === now)}</Pressable>)}
    </View>
  </Emerge>;
}
