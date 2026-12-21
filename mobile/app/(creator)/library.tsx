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
import { Button, color, ErrorText, Field, Icon, LoadingCard, useReducedMotion, Screen, styles, Text, Wordmark } from '../../src/ui';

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
        backgroundColor: active || pressed ? color.softInk : 'transparent', borderWidth: 1, borderColor: active ? color.edge : 'transparent', flexDirection:'row',alignItems:'center',gap:12 })}>
      <Icon name={label==='New script'?'square.and.pencil':label==='Library'?'books.vertical':label==='Creator projects'?'video':label==='Campaigns & ideas'?'lightbulb':label==='Settings'?'gearshape':label==='Plan and usage'?'chart.bar':label==='Format Library'?'rectangle.stack':'tag'} fallback="›" size={18} tint={color.dim}/>
      <Text style={{ flex:1,fontSize:16,color:active?color.ink:color.text2 }}>{label}</Text>
    </Pressable>;
  }
  return <>
    <Screen header={<View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: menu }} onPress={() => setMenu(true)} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="line.3.horizontal" fallback="≡" tint={color.text2}/></Pressable>
      <View style={{ flex: 1 }}><Wordmark/></View>
      <Pressable accessibilityRole="button" accessibilityLabel={loading ? 'Refreshing…' : 'Refresh library'} disabled={loading} onPress={() => void refresh()} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow.clockwise" fallback="↻" tint={color.dim} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push('/settings')} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="person.crop.circle" fallback="○" size={24} tint={color.text2}/></Pressable>
    </View>}
    footer={<View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: color.bg, gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose brand" onPress={() => setMenu(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={styles.dim}>for <Text style={{ color: color.ink }}>{selected ? brandDisplay(selected) : 'an original script'}</Text> ⌄</Text>
      </Pressable>
      <ErrorText message={urlError} />
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color.panel, borderRadius: 16, borderWidth: 1, borderColor: desktop.line2, padding: 4, gap: 4 }}>
        <Field accessibilityLabel="Paste a video link" clearButtonMode="while-editing" placeholder="Paste a video link…" value={url} onChangeText={v => { setUrl(v); setUrlError(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={review}
          style={{ flex: 1, minWidth: 0, borderRadius: 12, borderColor: 'transparent', minHeight: 48, paddingHorizontal: 12 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Review video link" testID="create-script" accessibilityState={{ disabled: !url.trim() }} disabled={!url.trim()} onPress={review}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: desktop.action, opacity: !url.trim() ? 0.5 : pressed ? 0.8 : 1 })}><Icon name="arrow.up" fallback="↑" tint={desktop.onAction} /></Pressable>
      </View>
      <Text style={[styles.dim, { fontSize: 11, textAlign: 'center' }]}>Instagram or TikTok · review before generating</Text>
    </View>}>
      <View style={styles.bar}>
        <View style={{ flex: 1, minWidth: 120, gap: 4 }}><Text accessibilityRole="header" style={styles.h1}>{selected ? brandDisplay(selected) : 'Library'}</Text><Text style={styles.dim}>Your next video starts here.</Text></View>
        <Button compact label="New script" onPress={() => router.push('/create')}/>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Creator projects" onPress={() => router.push('/projects')} style={({pressed})=>({ flexDirection:'row',alignItems:'center',gap:10,minHeight:48,paddingVertical:8,opacity:pressed?0.6:1 })}>
        <Icon name="video" fallback="▷" tint={color.text2}/><Text style={[styles.body,{flex:1}]}>Continue in Studio</Text><Icon name="arrow.right" fallback="→" size={16} tint={color.dim}/>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, height: 48, backgroundColor: color.softInk, borderRadius: 999 }} contentContainerStyle={{ gap: 0, padding: 2 }}>
        {([['brand', 'By brand'], ['all', 'All videos'], ['original', 'Original scripts']] as const).map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: view.mode === id }} onPress={() => { setMode(id); if (id === 'original') setBrandId(null); }}
          style={{ minHeight: 44, paddingHorizontal: 13, justifyContent: 'center', borderRadius: 999, backgroundColor: view.mode === id ? color.fill : 'transparent', borderWidth: 1, borderColor: view.mode === id ? color.edge : 'transparent' }}><Text style={{ color: view.mode === id ? color.onFill : color.text2, fontSize: 13, textTransform: 'lowercase' }}>{id === 'original' ? 'Originals' : label}</Text></Pressable>)}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="New brand" onPress={() => router.push({ pathname: '/create', params: { addBrand: '1' } })} style={{ width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}><Icon name="plus" fallback="+" tint={color.text2}/></Pressable>
      </View>
      <Field accessibilityLabel="Search library" clearButtonMode="while-editing" placeholder="Search scripts, brands, formats…" value={query} onChangeText={setQuery} returnKeyType="search" />
      <ErrorText message={error} />
      {data?.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your web scripts and brands loaded. Additional mobile jobs are unavailable.</Text>}
      {!data&&loading&&<LoadingCard label="Loading your brands and scripts…"/>}
      {!loading && !view.groups.length && !error && <View style={[styles.card, { paddingVertical: 28 }]}><Text style={styles.h2}>{!data ? 'Opening your library…' : query ? 'No matching scripts' : 'No scripts yet'}</Text><Text style={styles.dim}>{query ? 'Try another title, brand or source link.' : 'Paste a video link below to get started.'}</Text></View>}
      {view.groups.map(group => <View key={group.id} style={{ gap: 10, paddingTop: 4, paddingBottom: 12 }}>
        <View style={[styles.bar, { paddingHorizontal: 6 }]}><Text style={[styles.h2, { flex: 1, fontSize: 16, fontWeight: '700' }]}>{view.mode === 'brand' ? brandDisplay({ id: group.id, name: group.title }) : scriptDisplay(group.jobs[0], group.title).title}</Text><Text style={styles.mono}>{group.ready} ready{group.writing ? ` · ${group.writing} writing` : ''}</Text></View>
        {!group.jobs.length && <View style={[styles.card, { borderRadius: desktop.scriptRadius }]}><Text style={styles.dim}>No scripts for this brand yet.</Text></View>}
        {group.jobs.map(job => {
          const display = scriptDisplay(job, scriptTitle(job, data));
          return <View key={job.id} style={{gap:8}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,borderBottomWidth:1,borderBottomColor:color.edge}}>
              <Pressable testID={`script-${job.id}`} accessibilityRole="button" accessibilityLabel={`${display.title}, ${display.example ? 'Example script' : statusLabel(job)}`} onPress={() => router.push({ pathname: '/scripts/[id]', params: { id: job.id, original: job.recordingVersion==='original'?'1':undefined } })}
                style={({pressed})=>({flex:1,minHeight:72,flexDirection:'row',alignItems:'center',gap:12,opacity:pressed?0.6:1})}>
                <View accessible={false} style={{width:48,height:64,borderRadius:10,backgroundColor:color.panel,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:color.edge}}><Icon name={job.noteKind==='campaign_template'?'text.alignleft':job.brandId?'doc.text':'play.rectangle'} fallback="▤" tint={desktop.action} size={22}/></View>
                <View style={{flex:1,gap:6}}><Text numberOfLines={2} style={[styles.body,{fontWeight:'600',fontSize:16,lineHeight:22}]}>{view.mode === 'brand' ? display.title : job.brandId ? brandDisplay({ id: job.brandId, name: job.brandName || view.brands.find(b => b.id === job.brandId)?.name || 'Brand script' }) : 'Original script'}</Text>
                  <Text style={[styles.pillText,{color:job.status==='error'?color.bad:color.dim}]}>{statusLabel(job)}{display.example ? ' · Example' : ''}</Text>
                </View>
              </Pressable>
              <RecordScriptButton job={job} title={display.title} compact/>
            </View>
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
          <View style={[styles.bar, { paddingHorizontal: 18, paddingTop: 6 }]}><Pressable accessibilityRole="button" accessibilityLabel="Lynxr — New script" onPress={() => navigate('/create')} style={{ minHeight: 44, justifyContent: 'center' }}><Wordmark /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={() => setMenu(false)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: color.edge, alignItems: 'center', justifyContent: 'center' }}><Icon name="xmark" fallback="×" size={16} tint={color.text2}/></View></Pressable></View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 6 }}>
            {nav('Home', () => closeMenu(() => router.replace('/')))}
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
