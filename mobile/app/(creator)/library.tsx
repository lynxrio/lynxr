import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RecordScriptButton } from '../../src/studio/RecordScriptButton';
import { scriptTitle, statusLabel, type Adaptation } from '../../src/contracts';
import { useLibrary } from '../../src/library';
import { PageLink } from '../../src/redesign/Pager';
import { EmptyTab, EmptyTile } from '../../src/redesign/EmptyTab';
import { answered, useAsked } from '../../src/redesign/pages';
import { ProjectList } from '../../src/redesign/ProjectList';
import { brandDisplay, scriptDisplay } from '../../src/script-display';
import { workspace } from '../../src/workspace';
import { Button, color, ErrorText, Field, Group, LoadingCard, Moment, NavigationRow, Screen, styles, Text } from '../../src/ui';

const parts = [['scripts', 'Scripts'], ['projects', 'Projects'], ['brands', 'Brands'], ['ideas', 'Ideas']] as const;
type Part = (typeof parts)[number][0];
export default function LibraryLink() { return <PageLink page="library" part={useLocalSearchParams<{ show?: string }>().show}/>; }
/** Everything they have made or saved, one kind at a time. */
export function Library() {
  const router = useRouter(), want = useAsked();
  const { data, error, loading, refresh } = useLibrary();
  const asked = parts.find(([id]) => id === want)?.[0];
  const [part, setPart] = useState<Part>(asked ?? 'scripts');
  useEffect(() => { if (asked) { setPart(asked); answered(); } }, [asked]);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const brands = useMemo(() => workspace(data, 'brand', null), [data]);
  // Brand by brand, then the ones that are just theirs.
  const groups = useMemo(() => {
    const own = workspace(data, 'original', null, query).groups;
    return [...workspace(data, 'brand', null, query).groups.map(g => ({ ...g, title: brandDisplay({ id: g.id, name: g.title }), mine: false })),
      { id: 'just-you', title: 'Just you', mine: true, jobs: own.flatMap(g => g.jobs), ready: own.reduce((n, g) => n + g.ready, 0), writing: own.reduce((n, g) => n + g.writing, 0) }].filter(g => g.jobs.length);
  }, [data, query]);
  const waiting = !data && loading;
  const addBrand = <Button secondary label="Add a brand" onPress={() => router.push({ pathname: '/brands', params: { edit: 'new' } })}/>;
  return <Screen bar scrollKey={part} onRefresh={() => { void refresh(); setAttempt(n => n + 1); }} refreshing={loading && !!data}
    header={<View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 8 }}><Text accessibilityRole="header" style={[styles.h1, { fontSize: 34, lineHeight: 42 }]}>Library</Text></View>}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -22 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 22 }}>
      {parts.map(([id, label]) => <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: part === id }} onPress={() => setPart(id)}
        style={{ minHeight: 44, paddingHorizontal: 17, justifyContent: 'center', borderRadius: 22, backgroundColor: part === id ? color.fill : color.softInk }}><Text style={{ color: part === id ? color.onFill : color.ink, fontSize: 15, fontWeight: '500' }}>{label}</Text></Pressable>)}
    </ScrollView>
    {(part === 'scripts' || part === 'brands') && <>
      <ErrorText message={error}/>
      {waiting && <LoadingCard label="Opening your library…"/>}
      {!data && !loading && <Button secondary label="Try again" onPress={() => void refresh()}/>}
    </>}
    {part === 'scripts' && data && <>
      {(!!query || groups.length > 0) && <Field accessibilityLabel="Search library" clearButtonMode="while-editing" placeholder="search" value={query} onChangeText={setQuery} returnKeyType="search"/>}
      {data.mobileUnavailable === true && <Text accessibilityLiveRegion="polite" style={styles.dim}>Your scripts and brands are here. Scripts being written right now aren’t showing.</Text>}
      {!loading && !groups.length && !error && (query ? <Moment title="Nothing matches that." detail="Try another title, brand or link." mood="curious"/>
        : <EmptyTile empty="No scripts yet" label="Add a script" hint="Paste a video link or your own" onPress={() => router.push('/script')}/>)}
      {groups.map(group => <View key={group.id} style={{ paddingTop: 8, gap: 12 }}>
        <View style={[styles.bar, { alignItems: 'baseline', paddingBottom: 2 }]}><Text own={!group.mine} style={[styles.h2, { flex: 1 }]}>{group.title}</Text><Text style={styles.mono}>{group.ready} ready{group.writing ? ` · ${group.writing} writing` : ''}</Text></View>
        <Group>{group.jobs.map((job: Adaptation) => {
          const display = scriptDisplay(job, scriptTitle(job, data));
          return <View key={job.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: color.edge }}>
            <Pressable testID={`script-${job.id}`} accessibilityRole="button" accessibilityLabel={`${display.title}, ${display.example ? 'Example script' : statusLabel(job)}`} onPress={() => router.push({ pathname: '/scripts/[id]', params: { id: job.id, original: job.recordingVersion === 'original' ? '1' : undefined } })}
              style={({ pressed }) => ({ flex: 1, minHeight: 68, justifyContent: 'center', gap: 3, paddingVertical: 13, opacity: pressed ? 0.55 : 1 })}>
              <Text own numberOfLines={2} style={[styles.body, { fontWeight: '500' }]}>{display.title}</Text>
              <Text style={[styles.mono, job.status === 'error' && { color: color.bad }]}>{statusLabel(job)}{display.example ? ' · Example' : ''}</Text>
            </Pressable>
            <RecordScriptButton job={job} title={display.title} compact/>
          </View>;
        })}</Group>
      </View>)}
    </>}
    {part === 'projects' && <ProjectList attempt={attempt} again={() => setAttempt(n => n + 1)}/>}
    {part === 'brands' && data && <>
      {!brands.brands.length && <EmptyTab title="No brands yet">{addBrand}</EmptyTab>}
      {brands.brands.length > 0 && <Group>{brands.brands.map(b => {
        const ready = brands.groups.find(g => g.id === b.id)?.ready ?? 0;
        return <NavigationRow key={b.id} own icon="tag" label={brandDisplay(b)} detail={ready ? `${ready} ${ready === 1 ? 'script' : 'scripts'} ready` : 'No scripts yet'} onPress={() => router.push({ pathname: '/brands', params: { edit: b.id } })}/>;
      })}</Group>}
      {brands.brands.length > 0 && addBrand}
    </>}
    {part === 'ideas' && <Group>
      <NavigationRow icon="lightbulb" label="Briefs and ideas" detail="Paste a brand’s brief, get ideas to film" onPress={() => router.push('/discover')}/>
      <NavigationRow icon="rectangle.stack" label="Video formats" detail="Shapes for your next video" onPress={() => router.push('/formats')}/>
    </Group>}
  </Screen>;
}
