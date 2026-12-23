import {RecordScriptButton} from '../../src/studio/RecordScriptButton';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scriptTitle, statusLabel } from '../../src/contracts';
import { useLibrary } from '../../src/library';
import { brandDisplay, scriptDisplay } from '../../src/script-display';
import { workspace, type LibraryMode } from '../../src/workspace';
import { desktop } from '../../src/theme';
import { videoUrl } from '../../src/video-url';
import { Button, color, ErrorText, Field, Icon, LoadingCard, Moment, Press, useReducedMotion, Screen, styles, Text, Wordmark } from '../../src/ui';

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
  const icons = { Home: 'house', 'New script': 'square.and.pencil', Library: 'books.vertical', 'Edit brands': 'pencil', 'Your plan': 'chart.bar', 'Briefs and ideas': 'lightbulb', 'Video formats': 'rectangle.stack', 'Your projects': 'film', Settings: 'gearshape' } as const;
  function nav(label: string, action: () => void, active = false, own = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={action}
      style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 14, borderRadius: 24, backgroundColor: active ? color.softInk : 'transparent', opacity: pressed ? 0.55 : 1, flexDirection: 'row', alignItems: 'center', gap: 13 })}>
      <Icon name={own ? 'tag' : icons[label as keyof typeof icons]} fallback="›" size={19} tint={color.ink}/>
      <Text own={own} style={[styles.body, { flex: 1, fontWeight: active ? '600' : '400' }]}>{label}</Text>
    </Pressable>;
  }
  return <>
    <Screen onRefresh={() => void refresh()} refreshing={loading && !!data} header={<View style={{ paddingHorizontal: 12, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: menu }} onPress={() => setMenu(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="line.3.horizontal" fallback="≡"/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push('/settings')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="person" fallback="○"/></Pressable>
    </View>}
    footer={<View style={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 8, gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose brand" onPress={() => setMenu(true)} style={{ minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={styles.dim}>writing for <Text own={!!selected} style={{ color: color.ink, fontWeight: '600' }}>{selected ? brandDisplay(selected) : 'just you'}</Text></Text><Icon name="chevron.down" fallback="⌄" size={11} tint={color.dim}/>
      </Pressable>
      <ErrorText message={urlError} />
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: desktop.surface, borderRadius: 29, boxShadow: desktop.shadowCard, padding: 6, gap: 4 }}>
        <Field accessibilityLabel="Paste a video link" clearButtonMode="while-editing" placeholder="paste a tiktok or instagram video" value={url} onChangeText={v => { setUrl(v); setUrlError(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={review}
          style={{ flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: 'transparent', minHeight: 46, paddingHorizontal: 14 }} />
        <Press accessibilityRole="button" accessibilityLabel="Use this video" testID="create-script" accessibilityState={{ disabled: !url.trim() }} disabled={!url.trim()} onPress={review}
          style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: url.trim() ? desktop.action : desktop.disabled }}><Icon name="arrow.up" fallback="↑" size={18} tint={url.trim() ? desktop.onAction : desktop.onDisabled} /></Press>
      </View>
    </View>}>
      <Text own={!!selected} accessibilityRole="header" style={styles.h1}>{selected ? brandDisplay(selected) : 'Your scripts'}</Text>
      <Field accessibilityLabel="Search library" clearButtonMode="while-editing" placeholder="search" value={query} onChangeText={setQuery} returnKeyType="search" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
          {([['brand', 'By brand'], ['all', 'All'], ['original', 'Just you']] as const).map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: view.mode === id }} onPress={() => { setMode(id); if (id === 'original') setBrandId(null); }}
            style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, backgroundColor: view.mode === id ? color.fill : color.softInk }}><Text style={{ color: view.mode === id ? color.onFill : color.ink, fontSize: 15, fontWeight: '500' }}>{label}</Text></Pressable>)}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="New brand" onPress={() => router.push({ pathname: '/create', params: { addBrand: '1' } })} style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}><Icon name="plus" fallback="+"/></Pressable>
      </View>
      <ErrorText message={error} />
      {data?.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your scripts and brands are here. Scripts being written right now aren’t showing.</Text>}
      {!data && loading && <LoadingCard label="Opening your library…"/>}
      {!data && !loading && <Button secondary label="Try again" onPress={() => void refresh()}/>}
      {data && !loading && !view.groups.length && !error && <Moment title={query ? 'Nothing matches that.' : 'No scripts yet'} detail={query ? 'Try another title, brand or link.' : 'Paste a video you like below.'} mood={query ? 'curious' : 'happy'}/>}
      {view.groups.map(group => <View key={group.id} style={{ paddingTop: 8 }}>
        <View style={[styles.bar, { alignItems: 'baseline', paddingBottom: 2 }]}><Text own style={[styles.h2, { flex: 1 }]}>{view.mode === 'brand' ? brandDisplay({ id: group.id, name: group.title }) : scriptDisplay(group.jobs[0], group.title).title}</Text><Text style={styles.mono}>{group.ready} ready{group.writing ? ` · ${group.writing} writing` : ''}</Text></View>
        {!group.jobs.length && <Text style={[styles.dim, { paddingVertical: 12 }]}>No scripts for this brand yet.</Text>}
        {group.jobs.map(job => {
          const display = scriptDisplay(job, scriptTitle(job, data)), byBrand = view.mode === 'brand';
          return <View key={job.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: color.edge }}>
            <Pressable testID={`script-${job.id}`} accessibilityRole="button" accessibilityLabel={`${display.title}, ${display.example ? 'Example script' : statusLabel(job)}`} onPress={() => router.push({ pathname: '/scripts/[id]', params: { id: job.id, original: job.recordingVersion==='original'?'1':undefined } })}
              style={({pressed})=>({ flex: 1, minHeight: 68, justifyContent: 'center', gap: 3, paddingVertical: 13, opacity: pressed ? 0.55 : 1 })}>
              <Text own={byBrand || !!job.brandId} numberOfLines={2} style={[styles.body, { fontWeight: '500' }]}>{byBrand ? display.title : job.brandId ? brandDisplay({ id: job.brandId, name: job.brandName || view.brands.find(b => b.id === job.brandId)?.name || 'Brand script' }) : 'Just you'}</Text>
              <Text style={[styles.mono, job.status === 'error' && { color: color.bad }]}>{statusLabel(job)}{display.example ? ' · Example' : ''}</Text>
            </Pressable>
            <RecordScriptButton job={job} title={display.title} compact/>
          </View>;
        })}
      </View>)}
    </Screen>
    <Modal visible={menu} transparent animationType={reducedMotion ? "none" : "fade"} onRequestClose={() => closeMenu()}
      onDismiss={() => { const action = afterDismiss.current; afterDismiss.current = null; action?.(); }}>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: desktop.scrim, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6, paddingHorizontal: 10 }}>
        <View accessibilityViewIsModal style={{ width: '84%', maxWidth: 320, backgroundColor: desktop.glassSolid, borderRadius: desktop.cardRadius, boxShadow: desktop.shadowCard, overflow: 'hidden' }}>
          <View style={[styles.bar, { paddingLeft: 24, paddingRight: 10, paddingTop: 10 }]}><Wordmark /><Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenu(false)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="xmark" fallback="×" size={17}/></Pressable></View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10, gap: 2 }}>
            {nav('Home', () => closeMenu(() => router.replace('/')))}
            {nav('New script', () => navigate('/create'))}
            {nav('Library', () => { setBrandId(null); setMode(null); setQuery(''); setMenu(false); }, !brandId)}
            {nav('Your projects', () => navigate('/projects'))}
            <Text style={[styles.kicker, { paddingHorizontal: 14, paddingTop: 22, paddingBottom: 4 }]}>Brands</Text>
            {view.brands.map(b => <View key={b.id}>{nav(brandDisplay(b), () => { setBrandId(b.id); setMode('brand'); setQuery(''); setMenu(false); }, brandId === b.id, true)}</View>)}
            {nav('Edit brands', () => navigate('/brands'))}
            <View style={{ height: 18 }} />
            {nav('Briefs and ideas', () => navigate('/discover'))}
            {nav('Video formats', () => navigate('/formats'))}
            {nav('Your plan', () => navigate('/plan'))}
            {nav('Settings', () => navigate('/settings'))}
          </ScrollView>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenu(false)} style={{ flex: 1 }} />
      </View>
    </Modal>
  </>;
}
