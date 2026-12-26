import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { useShown } from '../../src/redesign/front';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSession } from '../../src/auth';
import { haptic } from '../../src/haptics';
import { none, videoBrand } from '../../src/redesign/brand-of';
import { howMany, inOrder, nameIn, shelves, type Kind } from '../../src/redesign/folder-choice';
import { setOrder, useOrders } from '../../src/redesign/folder-order';
import { peek } from '../../src/redesign/Folders';
import { LibraryFolders } from '../../src/redesign/LibraryFolders';
import { PageLink } from '../../src/redesign/Pager';
import { answered, useAsked } from '../../src/redesign/pages';
import { useStuff } from '../../src/redesign/use-stuff';
import { Button, color, ErrorText, Icon, LoadingCard, Screen, styles, Text } from '../../src/ui';

const asked: Record<string, Kind> = { scripts: 'scripts', projects: 'videos', finished: 'finished' };
export default function LibraryLink() { return <PageLink page="library" part={useLocalSearchParams<{ show?: string }>().show}/>; }
/** Everything they have made or saved, brand by brand. Each folder opens as a page of its own. */
export function Library() {
  const router = useRouter(), want = useAsked(), { width } = useWindowDimensions(), owner = useSession()!.user.id;
  const { data, error, loading, refresh, filing, local, localError, again, brands, known, heads, holds, waiting } = useStuff(owner);
  const [chosen, setChosen] = useState<string | null>(null), [land, setLand] = useState<{ kind: Kind; id: string } | null>(null);
  const orders = useOrders(owner), [moving, setMoving] = useState(false);
  const folder = (kind: Kind, brand?: string) => router.push({ pathname: '/folder', params: { kind, ...(brand === undefined ? {} : { brand }) } });
  // Once the pages above this one have closed, or it would close with them.
  const next = (kind: Kind, brand?: string) => setTimeout(() => folder(kind, brand), 0);
  // Asked for as "brand:id" from a folder on home, "all" for library itself, as "scripts" for all of those, or as "scripts#id" to open the folder that one is in.
  useEffect(() => {
    if (!want) return;
    answered(); setLand(null);
    if (want.startsWith('brand:')) { setChosen(want.slice(6)); return; }
    const [name, id] = want.split('#'), kind = asked[name!];
    if (kind && id) setLand({ kind, id }); else if (kind) next(kind);
  }, [want]);
  useEffect(() => {
    if (!land || !local || !filing) return;
    const p = local.find(p => p.id === land.id);
    if (p) { const brand = videoBrand(p, filing, known); setLand(null); setChosen(brand); next(land.kind, brand); return; }
    // Just saved, so it may take a moment to be there.
    const t = setTimeout(() => { setLand(null); folder(land.kind); }, 1500);
    return () => clearTimeout(t);
  }, [land, local, filing, known]);

  // Until they pick one: the first brand with something in it.
  const at = heads.some(h => h.id === chosen) ? chosen! : (brands.find(b => howMany(holds('scripts', b.id)) + howMany(holds('videos', b.id)) > 0)?.id ?? none);
  const open = (id: string) => { haptic('tick'); setChosen(id); };
  // A new brand opens as soon as it is saved.
  const making = useRef<ReadonlySet<string> | null>(null);
  // Back without one: a brand made some other day has nothing to do with this.
  useShown(useCallback(()=>{const t=setTimeout(()=>{making.current=null;},1500);return()=>clearTimeout(t);},[]));
  const addBrand = () => { making.current = known; router.push({ pathname: '/brands', params: { edit: 'new' } }); };
  useEffect(() => { const was = making.current, fresh = was && brands.find(b => !was.has(b.id)); if (!fresh) return; making.current = null; setChosen(fresh.id); }, [brands]);

  // The chosen brand stays in view when there are more than fit.
  const row = useRef<ComponentRef<typeof ScrollView>>(null), spots = useRef(new Map<string, number>());
  const reach = (id: string) => { const x = spots.current.get(id); if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 60), animated: true }); };
  useEffect(() => reach(at), [at]);
  return <Screen bar still={moving} scrollKey={at} onRefresh={() => { void refresh(); again(); }} refreshing={loading && !!data}
    header={<View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingLeft: 22, paddingRight: 12, paddingTop: 10, paddingBottom: 8 }}><Text accessibilityRole="header" style={[styles.h1, { flex: 1, fontSize: 34, lineHeight: 42 }]}>Library</Text>
      {at !== none && !moving && <Button quiet compact label="Edit brand" onPress={() => router.push({ pathname: '/brands', params: { edit: at } })}/>}</View>}>
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -22 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 22 }}>
      {heads.map(h => <Pressable key={h.id} accessibilityRole="tab" accessibilityLabel={h.name} accessibilityState={{ selected: at === h.id }} onPress={() => open(h.id)} onLayout={e => { const first = !spots.current.has(h.id); spots.current.set(h.id, e.nativeEvent.layout.x); if (first && h.id === at) reach(at); }}
        style={{ minHeight: 44, maxWidth: 220, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, backgroundColor: at === h.id ? color.fill : color.softInk }}><Text own={h.own} numberOfLines={1} style={{ color: at === h.id ? color.onFill : color.ink, fontSize: 15, fontWeight: '500' }}>{h.name}</Text></Pressable>)}
      {!!data && <Pressable accessibilityRole="button" accessibilityLabel="Add a brand" onPress={() => addBrand()}
        style={({ pressed }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: brands.length ? 0 : 14, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: color.softInk, opacity: pressed ? 0.55 : 1 })}><Icon name="plus" fallback="+" size={16}/>{!brands.length && <Text style={{ fontSize: 15, fontWeight: '500' }}>Add a brand</Text>}</Pressable>}
    </ScrollView>
    <ErrorText message={error}/><ErrorText message={localError}/>
    {!data && !loading && <Button secondary label="Try again" onPress={() => void refresh()}/>}
    {waiting || !orders ? <LoadingCard label="Opening your library…"/> : <View style={{ paddingTop: 14 }}><LibraryFolders key={at} owner={owner} width={width - 44} now={inOrder(shelves(at), orders[at])} put={next => setOrder(owner, at, next)} moving={setMoving} look={kind => { const box = holds(kind, at); return { label: nameIn(kind, at), count: howMany(box), holds: peek(box), open: () => folder(kind, at) }; }}/></View>}
  </Screen>;
}
