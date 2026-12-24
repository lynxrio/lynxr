import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSession } from '../../src/auth';
import type { Project } from '../../src/studio/model';
import { savedScripts, unfilmed } from '../../src/studio/own-script';
import { studioService } from '../../src/studio/service';
import { RecordScriptButton } from '../../src/studio/RecordScriptButton';
import { entries, scriptTitle, statusLabel, type Adaptation } from '../../src/contracts';
import { haptic } from '../../src/haptics';
import { useLibrary } from '../../src/library';
import { PageLink } from '../../src/redesign/Pager';
import { useShown } from '../../src/redesign/front';
import { filmFor, slideTo } from '../../src/redesign/pages';
import { none, scriptBrand, videoBrand } from '../../src/redesign/brand-of';
import { EmptyTile } from '../../src/redesign/EmptyTab';
import { putWith, useFiling } from '../../src/redesign/filing';
import { Folders, type Cover } from '../../src/redesign/Folders';
import { MoveButton, MoveSheet } from '../../src/redesign/MoveSheet';
import { answered, useAsked } from '../../src/redesign/pages';
import { ProjectList } from '../../src/redesign/ProjectList';
import { blank, postable } from '../../src/redesign/waiting';
import { brandDisplay, scriptDisplay } from '../../src/script-display';
import { workspace } from '../../src/workspace';
import { Button, color, ErrorText, Field, Group, Icon, LoadingCard, Moment, Screen, styles, Text } from '../../src/ui';

const parts = ['scripts', 'projects', 'finished'] as const;
type Part = (typeof parts)[number];
type Moving = { id: string; title: string; at: string };
/** Every brand at once. Only from the folders on home, which count everything. */
const every = 'every';
export default function LibraryLink() { return <PageLink page="library" part={useLocalSearchParams<{ show?: string }>().show}/>; }
/** Everything they have made or saved, brand by brand, each with its own three folders. */
export function Library() {
  const router = useRouter(), want = useAsked(), { width } = useWindowDimensions();
  const { data, error, loading, refresh } = useLibrary();
  const owner = useSession()!.user.id, filing = useFiling(owner);
  const [part, setPart] = useState<Part>('scripts'), [chosen, setChosen] = useState<string | null>(null), [land, setLand] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0), [query, setQuery] = useState('');
  const [moving, setMoving] = useState<Moving | null>(null), [moveError, setMoveError] = useState<string | null>(null), [said, setSaid] = useState<string | null>(null);
  // Asked for as "scripts", or as "scripts#id" to land on the brand that one is with.
  useEffect(() => {
    if (!want) return;
    const [kind, id] = want.split('#'), next = parts.find(p => p === kind);
    if (next) { setPart(next); setQuery(''); setSaid(null); if (id) setLand(id); else setChosen(every); }
    answered();
  }, [want]);
  // The scripts they pasted or typed themselves live on this iPhone, so they show with no connection too.
  const studio = useMemo(() => studioService(owner), [owner]), [local, setLocal] = useState<Project[] | null>(null), [localError, setLocalError] = useState<string | null>(null);
  useShown(useCallback(() => {
    let on = true;
    void studio.list().then(all => { if (on) { setLocal(all.filter(p => !p.damaged)); setLocalError(null); } }).catch(() => { if (on) { setLocal(old => old ?? []); setLocalError('What’s saved on this iPhone didn’t load. It’s safe. Pull down to try again.'); } });
    return () => { on = false; };
  }, [studio, attempt, part]));

  const brands = useMemo(() => workspace(data, 'brand', null).brands, [data]), known = useMemo(() => new Set(brands.map(b => b.id)), [brands]);
  const heads = useMemo(() => [...brands.map(b => ({ id: b.id, name: brandDisplay(b), own: true })), { id: none, name: 'General', own: false }], [brands]);
  const nameOf = (id: string) => heads.find(h => h.id === id)!.name;
  const jobBrand = (j: Adaptation) => scriptBrand(j, filing ?? {}, known), brandOf = (p: Project) => videoBrand(p, filing ?? {}, known);
  const jobs = useMemo(() => workspace(data, 'all', null).groups.flatMap(g => g.jobs), [data]);
  const videos = useMemo(() => [...local ?? []].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [local]);
  const saved = useMemo(() => savedScripts(videos, entries(data)), [videos, data]);
  // Until they pick one: the first brand with something in it.
  const used = new Set([...jobs.map(jobBrand), ...videos.filter(p => !blank(p)).map(brandOf)]);
  const at = chosen === every || heads.some(h => h.id === chosen) ? chosen! : (heads.find(h => used.has(h.id)) ?? heads[0]!).id;
  const inside = (id: string) => at === every || id === at;
  useEffect(() => { const p = land && local?.find(p => p.id === land); if (p && filing) { setChosen(brandOf(p)); setLand(null); } }, [land, local, filing, known]);

  const mine = saved.filter(p => inside(brandOf(p))), written = jobs.filter(j => inside(jobBrand(j)));
  const footage = videos.filter(p => !blank(p) && !unfilmed(p) && inside(brandOf(p))), finished = footage.filter(postable);
  const needle = query.trim().normalize('NFKC').toLowerCase(), has = (...words: (string | null | undefined)[]) => !needle || words.join(' ').normalize('NFKC').toLowerCase().includes(needle);
  const mineShown = mine.filter(p => has(p.script.title, ...p.shots.map(s => s.spoken))), writtenShown = written.filter(j => has(scriptTitle(j, data), j.sourceUrl, j.adaptation?.hook, j.format?.name));
  const covers = (from: Project[]): Cover[] => from.slice(0, 2).map(p => ({ project: p.id, file: p.takes.find(t => t.state === 'ready')?.file ?? '', start: 0 })).filter(c => c.file);
  const waiting = !data && loading || !local || !filing, tagged = (id: string) => at === every && id !== none ? ` · ${nameOf(id)}` : '';

  // A new brand opens as soon as it is saved, with whatever it was made for already in it.
  const making = useRef<{ known: ReadonlySet<string>; item: Moving | null } | null>(null);
  const addBrand = (item: Moving | null) => { making.current = { known, item }; setMoving(null); router.push({ pathname: '/brands', params: { edit: 'new' } }); };
  async function move(item: Moving, to: string, name: string) {
    setMoveError(null);
    try {
      if (to !== item.at) { await putWith(owner, item.id, to); haptic('success'); setSaid(`Moved to ${name}`); AccessibilityInfo.announceForAccessibility(`Moved to ${name}`); }
      setMoving(null);
    } catch { setMoving(item); setMoveError('That didn’t move. Try again.'); }
  }
  useEffect(() => {
    const m = making.current, fresh = m && brands.find(b => !m.known.has(b.id));
    if (!m || !fresh) return;
    making.current = null; setSaid(null); setChosen(fresh.id);
    if (m.item) void move(m.item, fresh.id, brandDisplay(fresh));
  }, [brands]);
  useShown(useCallback(() => () => { setSaid(null); }, []));
  const open = (id: string) => { haptic('tick'); setChosen(id); setQuery(''); setSaid(null); };
  const show = (next: Part) => { haptic('tick'); if (chosen !== every) setChosen(at); setPart(next); setQuery(''); setSaid(null); };
  const ask = (item: Moving) => { if (chosen !== every) setChosen(at); setMoveError(null); setSaid(null); setMoving(item); };
  const here = at === every || at === none ? undefined : at;

  // The chosen brand stays in view when there are more than fit.
  const row = useRef<ComponentRef<typeof ScrollView>>(null), spots = useRef(new Map<string, number>());
  const reach = (id: string) => { const x = spots.current.get(id); if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 60), animated: true }); };
  useEffect(() => reach(at), [at]);

  return <Screen bar scrollKey={at + part} onRefresh={() => { void refresh(); setAttempt(n => n + 1); }} refreshing={loading && !!data}
    header={<View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingLeft: 22, paddingRight: 12, paddingTop: 10, paddingBottom: 8 }}><Text accessibilityRole="header" style={[styles.h1, { flex: 1, fontSize: 34, lineHeight: 42 }]}>Library</Text>
      {here && <Button quiet compact label="Edit brand" onPress={() => router.push({ pathname: '/brands', params: { edit: here } })}/>}</View>}>
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -22 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 22 }}>
      {heads.map(h => <Pressable key={h.id} accessibilityRole="tab" accessibilityLabel={h.name} accessibilityState={{ selected: at === h.id }} onPress={() => open(h.id)} onLayout={e => { const first = !spots.current.has(h.id); spots.current.set(h.id, e.nativeEvent.layout.x); if (first && h.id === at) reach(at); }}
        style={{ minHeight: 44, maxWidth: 220, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, backgroundColor: at === h.id ? color.fill : color.softInk }}><Text own={h.own} numberOfLines={1} style={{ color: at === h.id ? color.onFill : color.ink, fontSize: 15, fontWeight: '500' }}>{h.name}</Text></Pressable>)}
      {!!data && <Pressable accessibilityRole="button" accessibilityLabel="Add a brand" onPress={() => addBrand(null)}
        style={({ pressed }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: brands.length ? 0 : 14, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: color.softInk, opacity: pressed ? 0.55 : 1 })}><Icon name="plus" fallback="+" size={16}/>{!brands.length && <Text style={{ fontSize: 15, fontWeight: '500' }}>Add a brand</Text>}</Pressable>}
    </ScrollView>
    <ErrorText message={error}/><ErrorText message={localError}/>
    {!data && !loading && <Button secondary label="Try again" onPress={() => void refresh()}/>}
    {waiting ? <LoadingCard label="Opening your library…"/> : <>
      <View style={{ paddingTop: 14 }}><Folders owner={owner} width={width - 44} all={[
        { label: 'scripts', count: mine.length + written.length, holds: 'pages', on: part === 'scripts', open: () => show('scripts') },
        { label: 'footage', count: footage.length, holds: covers(footage), on: part === 'projects', open: () => show('projects') },
        { label: 'finished', count: finished.length, holds: covers(finished), on: part === 'finished', open: () => show('finished') },
      ]}/></View>
      {said && <Text own accessibilityLiveRegion="polite" style={styles.dim}>{said}</Text>}
      {part === 'scripts' && <>
        {data?.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your scripts and brands are here. Scripts being written right now aren’t showing.</Text>}
        {(!!query || mine.length + written.length > 5) && <Field accessibilityLabel="Search these scripts" clearButtonMode="while-editing" placeholder="search" value={query} onChangeText={setQuery} returnKeyType="search"/>}
        {!mineShown.length && !writtenShown.length && !error && !localError && (query ? <Moment title="Nothing matches that." detail="Try another title or link." mood="curious"/>
          : <EmptyTile empty="No scripts yet" label="Add a script" hint="Paste a video link or your own" onPress={() => router.push({ pathname: '/script', params: { brand: here } })}/>)}
        {mineShown.length + writtenShown.length > 0 && <Group>{mineShown.map(p => {
          const title = scriptDisplay(p.script.snapshot, p.script.title).title, brand = brandOf(p);
          return <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: color.edge }}>
            <Pressable testID={`saved-${p.id}`} accessibilityRole="button" accessibilityLabel={`${title}, Ready`} onPress={() => router.push({ pathname: '/studio/[project]', params: { project: p.id } })}
              style={({ pressed }) => ({ flex: 1, minHeight: 68, justifyContent: 'center', gap: 3, paddingVertical: 13, opacity: pressed ? 0.55 : 1 })}>
              <Text own numberOfLines={2} style={[styles.body, { fontWeight: '500' }]}>{title}</Text><Text own style={styles.mono}>ready{tagged(brand)}</Text>
            </Pressable>
            <Button secondary compact label="Film" accessibilityLabel={`Film ${title}`} onPress={() => router.push({ pathname: '/studio/[project]', params: { project: p.id, film: '1' } })}/>
            <MoveButton title={title} onPress={() => ask({ id: p.id, title, at: brand })}/>
          </View>;
        })}{writtenShown.map(job => {
          const display = scriptDisplay(job, scriptTitle(job, data)), brand = jobBrand(job);
          return <View key={job.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: color.edge }}>
            <Pressable testID={`script-${job.id}`} accessibilityRole="button" accessibilityLabel={`${display.title}, ${display.example ? 'Example script' : statusLabel(job)}`} onPress={() => router.push({ pathname: '/scripts/[id]', params: { id: job.id } })}
              style={({ pressed }) => ({ flex: 1, minHeight: 68, justifyContent: 'center', gap: 3, paddingVertical: 13, opacity: pressed ? 0.55 : 1 })}>
              <Text own numberOfLines={2} style={[styles.body, { fontWeight: '500' }]}>{display.title}</Text>
              <Text own style={[styles.mono, job.status === 'error' && { color: color.bad }]}>{statusLabel(job).toLowerCase()}{display.example ? ' · example' : ''}{tagged(brand)}</Text>
            </Pressable>
            <RecordScriptButton job={job} title={display.title} compact/>
            <MoveButton title={display.title} onPress={() => ask({ id: job.id, title: display.title, at: brand })}/>
          </View>;
        })}</Group>}
        {here && !query && mine.length + written.length > 0 && <Button quiet label="Add a script" onPress={() => router.push({ pathname: '/script', params: { brand: here } })}/>}
      </>}
      {part !== 'scripts' && <ProjectList key={part} only={part === 'finished' ? 'post' : undefined} attempt={attempt} again={() => setAttempt(n => n + 1)} among={p => inside(brandOf(p))} note={p => tagged(brandOf(p))}
        tail={(p, title) => <MoveButton title={title} onPress={() => ask({ id: p.id, title, at: brandOf(p) })}/>}
        empty={part === 'finished' ? <EmptyTile empty="Nothing finished yet" label="Open the editor" hint="Finish a video and it shows up here" onPress={() => slideTo('editor')}/>
          : <EmptyTile empty="No footage yet" label="Film a video" hint="Opens the camera" onPress={() => filmFor(here ?? undefined)}/>}/>}
    </>}
    {moving && <MoveSheet at={moving.at} heads={heads} error={moveError} pick={id => void move(moving, id, heads.find(h => h.id === id)!.own ? nameOf(id) : 'general')} add={() => addBrand(moving)} close={() => setMoving(null)}/>}
  </Screen>;
}
