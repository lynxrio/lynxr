import {RecordScriptButton} from '../../src/studio/RecordScriptButton';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scriptTitle, statusLabel } from '../../src/contracts';
import { useLibrary } from '../../src/library';
import { brandDisplay, scriptDisplay } from '../../src/script-display';
import { workspace, type LibraryMode } from '../../src/workspace';
import { desktop } from '../../src/theme';
import { videoUrl } from '../../src/video-url';
import { color, ErrorText, Field, Icon, LoadingCard, useReducedMotion, Screen, styles, Text, Wordmark } from '../../src/ui';

export default function Home() {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { data, error, loading, refresh } = useLibrary();
  const [mode, setMode] = useState<LibraryMode | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const afterDismiss = useRef<(() => void) | null>(null);
  const [query, setQuery] = useState('');
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const view = useMemo(() => workspace(data, mode, brandId, query), [data, mode, brandId, query]);
  const selected = view.brands.find(b => b.id === brandId);
  function closeMenu(action?: () => void) {
    // iOS must destroy the modal window before the route freezes this screen.
    // Otherwise its modal accessibility state can obscure Library on return.
    if (Platform.OS === 'ios' && menu) { afterDismiss.current = action || null; setMenu(false); }
    else { setMenu(false); action?.(); }
  }
  function navigate(path: '/discover' | '/create' | '/projects' | '/formats' | '/settings' | '/brands' | '/plan') { closeMenu(() => router.push(path)); }
  function review() {
    try { const canonical = videoUrl(url); setUrlError(null); router.push({ pathname: '/create', params: { url: canonical, brand: selected?.id || '' } }); }
    catch (e) { setUrlError((e as Error).message); }
  }
  function nav(label: string, action: () => void, active = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={action}
      style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999,
        backgroundColor: active || pressed ? color.softInk : 'transparent', borderWidth: 1, borderColor: active ? color.edge : 'transparent' })}>
      <Text style={{ fontSize: 16, color: active ? color.ink : color.text2, textTransform: 'lowercase' }}>{label}</Text>
    </Pressable>;
  }
  return <>
    <Screen contentStyle={{ paddingHorizontal: 10 }} header={<View style={{ marginHorizontal: 10, marginTop: 10, padding: 6, borderRadius: 28, borderWidth: 1, borderColor: color.edge, backgroundColor: color.panel, boxShadow: desktop.shadowCard, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: menu }} onPress={() => setMenu(true)} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><View accessible={false} style={{ gap: 3 }}>{[0, 1, 2].map(i => <View key={i} style={{ width: 16, height: 2, borderRadius: 1, backgroundColor: color.text2 }} />)}</View></Pressable>
      <Text accessibilityRole="header" style={[styles.dim, { flex: 1, textAlign: 'center', fontSize: 13, paddingLeft: 44 }]}>library</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={loading ? 'Refreshing…' : 'Refresh library'} disabled={loading} onPress={() => void refresh()} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow.clockwise" fallback="↻" tint={color.dim} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push('/settings')} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Image source={require('../../assets/mark.png')} style={{ width: 28, height: 28 }} accessible={false} /></Pressable>
    </View>}
    footer={<View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, backgroundColor: color.bg, gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose brand" onPress={() => setMenu(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={styles.dim}>for <Text style={{ color: color.ink }}>{selected ? brandDisplay(selected) : 'an original script'}</Text> ⌄</Text>
      </Pressable>
      <ErrorText message={urlError} />
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color.panel, borderRadius: 999, borderWidth: 1, borderColor: desktop.line2, padding: 5, gap: 5 }}>
        <Field accessibilityLabel="Paste a video link" clearButtonMode="while-editing" placeholder="Paste a video link…" value={url} onChangeText={v => { setUrl(v); setUrlError(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={review}
          style={{ flex: 1, minWidth: 0, borderRadius: 999, borderColor: 'transparent', minHeight: 48, paddingHorizontal: 12 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Review video link" testID="create-script" accessibilityState={{ disabled: !url.trim() }} disabled={!url.trim()} onPress={review}
          style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: color.fill, opacity: !url.trim() ? 0.5 : pressed ? 0.8 : 1 })}><Icon name="arrow.up" fallback="↑" tint={color.onFill} /></Pressable>
      </View>
      <Text style={[styles.dim, { fontSize: 11, textAlign: 'center' }]}>Instagram or TikTok · review before generating</Text>
    </View>}>
      {selected && <Text accessibilityRole="header" style={[styles.h1, { paddingHorizontal: 6 }]}>{brandDisplay(selected)}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, height: 50, backgroundColor: color.softInk, borderRadius: 999 }} contentContainerStyle={{ gap: 0, padding: 3 }}>
        {([['brand', 'By brand'], ['all', 'All videos'], ['original', 'Original scripts']] as const).map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: view.mode === id }} onPress={() => { setMode(id); if (id === 'original') setBrandId(null); }}
          style={{ minHeight: 44, paddingHorizontal: 13, justifyContent: 'center', borderRadius: 999, backgroundColor: view.mode === id ? color.fill : 'transparent', borderWidth: 1, borderColor: view.mode === id ? color.edge : 'transparent' }}><Text style={{ color: view.mode === id ? color.onFill : color.text2, fontSize: 13, textTransform: 'lowercase' }}>{label}</Text></Pressable>)}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="New brand" onPress={() => router.push({ pathname: '/create', params: { addBrand: '1' } })} style={{ width: 84, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: color.text2, fontSize: 13 }}>new brand</Text></Pressable>
      </View>
      <Field accessibilityLabel="Search library" clearButtonMode="while-editing" placeholder="Search scripts, brands, formats…" value={query} onChangeText={setQuery} returnKeyType="search" />
      <ErrorText message={error} />
      {data?.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your saved library is available. Generation and additional scripts couldn’t refresh; try again.</Text>}
      {!data&&loading&&<LoadingCard label="Loading your brands and scripts…"/>}
      {!loading && !view.groups.length && !error && <View style={[styles.card, { paddingVertical: 28 }]}><Text style={styles.h2}>{!data ? 'Opening your library…' : query ? 'No matching scripts' : 'No scripts yet'}</Text><Text style={styles.dim}>{query ? 'Try another title, brand or source link.' : 'Paste a video link below to get started.'}</Text></View>}
      {view.groups.map(group => <View key={group.id} style={{ gap: 10, paddingTop: 4, paddingBottom: 12 }}>
        <View style={[styles.bar, { paddingHorizontal: 6 }]}><Text style={[styles.h2, { flex: 1, fontSize: 16, fontWeight: '700' }]}>{view.mode === 'brand' ? brandDisplay({ id: group.id, name: group.title }) : scriptDisplay(group.jobs[0], group.title).title}</Text><Text style={styles.mono}>{group.ready} ready{group.writing ? ` · ${group.writing} writing` : ''}</Text></View>
        {!group.jobs.length && <View style={[styles.card, { borderRadius: desktop.scriptRadius }]}><Text style={styles.dim}>No scripts for this brand yet.</Text></View>}
        {group.jobs.map(job => {
          const display = scriptDisplay(job, scriptTitle(job, data));
          return <View key={job.id} style={{gap:8}}><Pressable testID={`script-${job.id}`} accessibilityRole="button" accessibilityLabel={`${display.title}, ${display.example ? 'Example script' : statusLabel(job)}`} onPress={() => router.push({ pathname: '/scripts/[id]', params: { id: job.id, original: job.recordingVersion==='original'?'1':undefined } })}
            style={({ pressed }) => [styles.card, { borderRadius: desktop.scriptRadius, minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.8 : 1 }]}>
            <View style={{ flex: 1, gap: 7 }}><Text style={[styles.body, { fontWeight: '600' }]}>{view.mode === 'brand' ? display.title : job.brandId ? brandDisplay({ id: job.brandId, name: job.brandName || view.brands.find(b => b.id === job.brandId)?.name || 'Brand script' }) : 'Original script'}</Text><Text style={styles.pillText}>{statusLabel(job)}{display.example ? ' · Example' : ''}{job.brandName ? ` · ${brandDisplay({ id: job.brandId || '', name: job.brandName })}` : ''}</Text></View><Icon name="chevron.right" fallback="›" size={16} tint={color.dim} />
          </Pressable>
          <RecordScriptButton job={job} title={display.title} compact/>
          </View>;
        })}
      </View>)}
    </Screen>
    <Modal visible={menu} transparent animationType={reducedMotion ? "none" : "fade"} onRequestClose={() => closeMenu()}
      onDismiss={() => { const action = afterDismiss.current; afterDismiss.current = null; action?.(); }}>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: desktop.scrim, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10, paddingHorizontal: 10 }}>
        {/* Keep dark system status icons legible; the modal inherits iOS bar style. */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: color.bg }} />
        <View accessibilityViewIsModal style={{ width: '84%', maxWidth: 300, backgroundColor: desktop.surface, borderRadius: desktop.cardRadius, borderWidth: 1, borderColor: desktop.line, boxShadow: desktop.shadowCard, overflow: 'hidden' }}>
          <View style={[styles.bar, { paddingHorizontal: 18, paddingTop: 6 }]}><Pressable accessibilityRole="button" accessibilityLabel="Lynxr — New script" onPress={() => navigate('/create')} style={{ minHeight: 44, justifyContent: 'center' }}><Wordmark /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenu(false)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: color.edge, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 20, color: color.text2 }}>←</Text></View></Pressable></View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 6 }}>
            {nav('New script', () => navigate('/create'))}
            {nav('Library', () => { setBrandId(null); setMode(null); setQuery(''); setMenu(false); }, !brandId)}
            <Text style={[styles.kicker, { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 6 }]}>Brands</Text>
            {view.brands.map(b => nav(brandDisplay(b), () => { setBrandId(b.id); setMode('brand'); setQuery(''); setMenu(false); }, brandId === b.id))}
            {nav('Brands', () => navigate('/brands'))}
            {nav('Plan and usage', () => navigate('/plan'))}
            <View style={[styles.divider, { marginVertical: 14 }]} />
            {nav('Campaigns & ideas', () => navigate('/discover'))}
            {nav('Format Library', () => navigate('/formats'))}
            {nav('Creator projects', () => navigate('/projects'))}
          </ScrollView>
          <View style={{ padding: 12, borderTopWidth: 1, borderColor: color.edge }}>{nav('Settings', () => navigate('/settings'))}</View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close drawer" onPress={() => setMenu(false)} style={{ flex: 1 }} />
      </View>
    </Modal>
  </>;
}
