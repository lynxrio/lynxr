import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { useSession } from '../../src/auth';
import { scriptTitle, statusLabel } from '../../src/contracts';
import { haptic } from '../../src/haptics';
import { pastedVideo } from '../../src/pasted';
import { none, scriptBrand, videoBrand } from '../../src/redesign/brand-of';
import { ClipGrid } from '../../src/redesign/ClipGrid';
import { EmptyTile } from '../../src/redesign/EmptyTab';
import { putWith } from '../../src/redesign/filing';
import { useShown } from '../../src/redesign/front';
import { howMany, isKind, nameIn, type Kind } from '../../src/redesign/folder-choice';
import { MoveButton, MoveSheet } from '../../src/redesign/MoveSheet';
import { filmFor, openPage } from '../../src/redesign/pages';
import { PasteButton } from '../../src/redesign/PasteButton';
import { ProjectList } from '../../src/redesign/ProjectList';
import { SavedVideos } from '../../src/redesign/SavedVideos';
import { Sheet } from '../../src/redesign/Sheet';
import { SoundList } from '../../src/redesign/SoundList';
import { SfxPackList } from '../../src/redesign/SfxPackList';
import { useStuff } from '../../src/redesign/use-stuff';
import { brandDisplay, scriptDisplay } from '../../src/script-display';
import { blankProject } from '../../src/studio/blank-project';
import { importPickedVideo } from '../../src/studio/import';
import type { Project } from '../../src/studio/model';
import { RecordScriptButton } from '../../src/studio/RecordScriptButton';
import { addClips, addSounds, each } from '../../src/studio/shelf';
import { Button, color, ErrorText, Field, Group, Icon, LoadingCard, Moment, Screen, styles, Text } from '../../src/ui';
import type { Adaptation } from '../../src/contracts';

type Moving = { id: string; title: string; at: string };
type Tile = { empty: string; label: string; hint: string; onPress: () => void };
/** One folder, opened: a page of its own. From library it holds what is for one brand, and from home all of its kind. */
export default function FolderPage() {
  const { kind, brand } = useLocalSearchParams<{ kind?: string; brand?: string }>(), router = useRouter();
  const known = !!kind && isKind(kind);
  useEffect(() => { if (!known) openPage(router, 'library'); }, [known]);
  return known ? <Opened key={kind + (brand ?? '')} kind={kind} brand={brand}/> : null;
}
function Opened({ kind, brand }: { kind: Kind; brand?: string }) {
  const router = useRouter(), owner = useSession()!.user.id;
  const { data, error, loading, refresh, filing, links, studio, localError, attempt, again, brands, known, heads, holds, waiting } = useStuff(owner);
  const box = holds(kind, brand), count = howMany(box), inBox = new Set(box.videos.map(p => p.id));
  const head = heads.find(h => h.id === brand), here = brand === undefined || brand === none ? undefined : brand, name = nameIn(kind, brand);
  const nameOf = (id: string) => heads.find(h => h.id === id)!.name, tagged = (id: string) => brand === undefined && id !== none ? ` · ${nameOf(id)}` : '';
  const jobBrand = (j: Adaptation) => scriptBrand(j, filing ?? {}, known), brandOf = (p: Project) => videoBrand(p, filing ?? {}, known);
  const [query, setQuery] = useState(''), needle = query.trim().normalize('NFKC').toLowerCase(), has = (...words: (string | null | undefined)[]) => !needle || words.join(' ').normalize('NFKC').toLowerCase().includes(needle);
  const scripts = box.saved.length + box.written.length, mineShown = box.saved.filter(p => has(p.script.title, ...p.shots.map(s => s.spoken))), writtenShown = box.written.filter(j => has(scriptTitle(j, data), j.sourceUrl, j.adaptation?.hook, j.format?.name));

  const [moving, setMoving] = useState<Moving | null>(null), [moveError, setMoveError] = useState<string | null>(null), [said, setSaid] = useState<string | null>(null);
  const ask = (item: Moving) => { setMoveError(null); setSaid(null); setMoving(item); };
  async function move(item: Moving, to: string, name: string) {
    setMoveError(null);
    try {
      if (to !== item.at) { await putWith(owner, item.id, to); haptic('success'); setSaid(`Moved to ${name}`); AccessibilityInfo.announceForAccessibility(`Moved to ${name}`); }
      setMoving(null);
    } catch { setMoving(item); setMoveError('That didn’t move. Try again.'); }
  }
  // A brand made for one of these takes it as soon as it is saved.
  const making = useRef<{ known: ReadonlySet<string>; item: Moving } | null>(null);
  // Back without one: a brand made some other day has nothing to do with it.
  useShown(useCallback(()=>{const t=setTimeout(()=>{making.current=null;},1500);return()=>clearTimeout(t);},[]));
  const addBrand = (item: Moving) => { making.current = { known, item }; setMoving(null); router.push({ pathname: '/brands', params: { edit: 'new' } }); };
  useEffect(() => {
    const m = making.current, fresh = m && brands.find(b => !m.known.has(b.id));
    if (!m || !fresh) return;
    making.current = null; void move(m.item, fresh.id, brandDisplay(fresh));
  }, [brands]);

  // Straight into the folder they are in: videos and b-roll from their photos, sounds from their files, and videos of others by link.
  const [pasting, setPasting] = useState(false), [adding, setAdding] = useState(false), [addError, setAddError] = useState<string | null>(null), lock = useRef(false);
  const put = (run: () => Promise<unknown>) => { if (lock.current) return; lock.current = true; setAdding(true); setAddError(null); void run().catch(e => setAddError(e instanceof Error && e.message ? e.message : 'That didn’t work. Try another one.')).finally(() => { lock.current = false; setAdding(false); again(); }); };
  const addVideos = async () => {
    // Every one that works is kept, also when another one doesn't.
    await each(await studio.pickVideos(10), async uri => {
      const p = await blankProject(owner, studio, data);
      await importPickedVideo(uri, Paths.cache.uri, { saveDraft: async () => {}, importMedia: source => studio.importMedia(p.id, p.shots[0]!.id, source), removeTemporary: async u => { const f = new File(u); if (f.exists) f.delete(); } });
      if (here) await putWith(owner, p.id, here);
    });
  };
  const puts: Partial<Record<Kind, Tile>> = {
    saved: { empty: 'No inspo videos yet', label: 'Add a video', hint: 'Paste a tiktok or reel link', onPress: () => { setAddError(null); setPasting(true); } },
    videos: { empty: `No ${name} yet`, label: 'Add videos', hint: 'Opens your photos', onPress: () => put(addVideos) },
    broll: { empty: 'No b-roll yet', label: 'Add b-roll', hint: 'Opens your photos', onPress: () => put(() => addClips(owner, studio)) },
    sfx: { empty: 'No sounds yet', label: 'Add sounds', hint: 'Opens your files', onPress: () => put(() => addSounds(owner, studio)) },
    scripts: { empty: 'No scripts yet', label: 'Add a script', hint: 'Paste a video link or your own', onPress: () => router.push({ pathname: '/script', params: here ? { brand: here } : {} }) },
  };
  const film = { label: 'Film a video', hint: 'Opens the camera', onPress: () => { openPage(router, 'library'); filmFor(here); } }, editor = { label: 'Open the editor', hint: 'Finish a video and it shows up here', onPress: () => openPage(router, 'editor') };
  const nothing: Partial<Record<Kind, Tile>> = { film: { ...puts.scripts!, empty: 'Nothing to film yet' }, edit: { empty: 'Nothing to edit yet', ...film }, post: { empty: 'Nothing to post yet', ...editor }, voice: { empty: 'No voiceovers yet', ...editor, hint: 'Record your voice over a video and it shows up here' }, finished: { empty: 'Nothing finished yet', ...editor } };
  const add = puts[kind], from = head?.name ?? 'home', leave = () => { if (router.canGoBack()) router.back(); else openPage(router, brand === undefined ? 'home' : 'library'); };
  return <Screen onRefresh={() => { void refresh(); again(); }} refreshing={loading && !!data}
    header={<View style={{ paddingHorizontal: 22, paddingBottom: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${from}`} onPress={leave} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, marginLeft: -4, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.5 : 1 })}><Icon name="chevron.left" fallback="‹" size={17}/><Text own={head?.own} numberOfLines={1} style={{ fontSize: 16, maxWidth: 240 }}>{from}</Text></Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}><Text accessibilityRole="header" style={[styles.h1, { flex: 1, fontSize: 34, lineHeight: 42 }]}>{name}</Text>
        {add && !waiting && count > 0 && <Button quiet compact label="Add" accessibilityLabel={add.label} disabled={adding} onPress={add.onPress}/>}</View>
    </View>}>
    <ErrorText message={error}/><ErrorText message={localError}/><ErrorText message={addError}/>
    {!data && !loading && <Button secondary label="Try again" onPress={() => void refresh()}/>}
    {waiting ? <LoadingCard label="Opening it…"/> : <>
      {said && <Text own accessibilityLiveRegion="polite" style={styles.dim}>{said}</Text>}
      {(kind === 'scripts' || kind === 'film') && data?.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your scripts and brands are here. Scripts being written right now aren’t showing.</Text>}
      {(!!query || scripts > 5) && <Field accessibilityLabel="Search these scripts" clearButtonMode="while-editing" placeholder="search" value={query} onChangeText={setQuery} returnKeyType="search"/>}
      {!!query && !mineShown.length && !writtenShown.length && <Moment title="Nothing matches that." detail="Try another title or link." mood="curious"/>}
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
      {kind === 'pack' && <Pressable accessibilityRole="button" accessibilityLabel="Add your own" accessibilityHint="Opens your files" accessibilityState={{ disabled: adding }} disabled={adding} onPress={() => put(() => addSounds(owner, studio))}
        style={({ pressed }) => ({ opacity: adding || pressed ? 0.55 : 1 })}><Group><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink }}><Icon name="plus" fallback="+" size={18} tint={color.bg}/></View>
          <View style={{ flex: 1, gap: 2 }}><Text style={[styles.body, { fontWeight: '600' }]}>add your own</Text><Text style={styles.mono}>sounds from your files</Text></View>
        </View></Group></Pressable>}
      {adding && <LoadingCard label="Adding it…"/>}
      {box.refs.length > 0 && <SavedVideos all={box.refs} mark={links.mark}/>}
      {box.clips.length > 0 && <ClipGrid owner={owner} all={box.clips}/>}
      {box.sounds.length > 0 && <SoundList owner={owner} all={box.sounds}/>}
      {kind === 'pack' && <SfxPackList/>}
      {!count && kind !== 'videos' && !localError && !adding && <EmptyTile {...(add ?? nothing[kind]!)}/>}
      {/* One that needs fixing isn't counted, but it is here to be found. */}
      {(kind === 'videos' || box.videos.length > 0) && <ProjectList attempt={attempt} again={again} among={p => inBox.has(p.id) || kind === 'videos' && !!(p as Project & { damaged?: boolean }).damaged && (brand === undefined || brandOf(p) === brand)} note={p => tagged(brandOf(p))} tail={(p, title) => <MoveButton title={title} onPress={() => ask({ id: p.id, title, at: brandOf(p) })}/>} empty={kind === 'videos' && !adding ? <EmptyTile {...puts.videos!}/> : <></>}/>}
    </>}
    {pasting && <Sheet title="Add a video" close={() => setPasting(false)}><PasteButton hint="In tiktok or instagram, tap share, then copy link" take={text => { const url = pastedVideo(text); if (!url) return false; setPasting(false); put(() => links.mark({ url }, 'add')); return true; }}/></Sheet>}
    {moving && <MoveSheet at={moving.at} heads={heads} error={moveError} pick={id => void move(moving, id, nameOf(id))} add={() => addBrand(moving)} close={() => setMoving(null)}/>}
  </Screen>;
}
