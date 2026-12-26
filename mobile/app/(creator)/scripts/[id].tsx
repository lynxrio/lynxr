import {Feedback} from '../../../src/Feedback';
import {templateContext} from '../../../../shared/campaign';
import {originalScript} from '../../../../shared/product';
import {RecordScriptButton} from '../../../src/studio/RecordScriptButton';
import { CloudScriptEditor } from '../../../src/CloudScriptEditor';
import { Text } from '../../../src/ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Alert, AppState, Linking, Pressable, View } from 'react-native';
import { canRetryJob, entries, scriptSections, scriptTitle } from '../../../src/contracts';
import { useSession } from '../../../src/auth';
import { mobileApi, jobMessage } from '../../../src/jobs';
import { client } from '../../../src/native-client';
import { useLibrary } from '../../../src/library';
import { brandDisplay, scriptDisplay } from '../../../src/script-display';
import { videoUrl } from '../../../src/video-url';
import { savedVideos } from '../../../src/saved-videos';
import { WritingScript } from '../../../src/WritingScript';
import { follow, looking, rowsOf, type Watch } from '../../../src/writing';
import { More } from '../../../src/redesign/ui';
import { openPage } from '../../../src/redesign/pages';
import { gotWanted } from '../../../src/auth-link';
import { beatColors } from '../../../src/theme';
import { Back, Button, Disclosure, ErrorText, Moment, Screen, styles } from '../../../src/ui';

/** "Do:" and "On screen:" are ours; the words after them are the script's. */
function Line({ line, caption }: { line: string; caption: boolean }) {
  const cue = /^(Do|On screen|Text): /.exec(line);
  if (cue) return <Text own selectable style={styles.dim}><Text style={[styles.dim, { fontWeight: '600' }]}>{cue[1]} </Text>{line.slice(cue[0].length)}</Text>;
  return <Text own selectable style={caption ? styles.body : { fontSize: 23, lineHeight: 32, fontWeight: '500', letterSpacing: -0.4 }}>{line}</Text>;
}

export default function ScriptDetail() {
  const { id, original, sent } = useLocalSearchParams<{ id: string; original?: string; sent?: string }>();
  const router = useRouter();
  const session = useSession()!;
  const [actionError, setActionError] = useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [editing,setEditing]=useState(false),[dirty,setDirty]=useState(false);
  // Sent a moment ago, so it may not be in the library yet.
  const [early,setEarly]=useState(sent==='1');
  useEffect(()=>{if(!early)return;const t=setTimeout(()=>setEarly(false),60000);return()=>clearTimeout(t);},[early]);
  useEffect(()=>{gotWanted();},[]);
  const { data, error, loading, refresh } = useLibrary();
  const owned = entries(data).find((entry) => entry.id === id);
  const job = owned && original==='1' ? originalScript(owned)??undefined : owned;
  const sections = job ? scriptSections(job) : [];
  const campaign=templateContext(job);
  const source = job?.sourceUrl || (Array.isArray(data?.library) ? data.library.find(item => item.id === job?.libraryId)?.url : undefined);
  let sourceUrl: string | undefined;
  try { if (source) sourceUrl = videoUrl(source); } catch { /* Unrecognized legacy sources remain text, never arbitrary links. */ }
  const display = job ? scriptDisplay(job, scriptTitle(job, data)) : null;
  const waiting = job?.status === 'queued' || job?.status === 'running' || !job && early;
  // One that finishes while they watch is printed in front of them. One that finished while they were away is just there.
  const [watch, setWatch] = useState<Watch>('new'), away = useRef(false), rows = useMemo(() => rowsOf(sections), [job]);
  const now = follow(watch, job?.status, away.current, rows.length), writing = now === 'on' || now === 'out';
  if (now !== watch) setWatch(now);
  useEffect(() => { const sub = AppState.addEventListener('change', to => { if (to === 'background') away.current = true; }); return () => sub.remove(); }, []);
  useEffect(() => { if (waiting && !loading && AppState.currentState !== 'background') away.current = false; }, [waiting, loading, data]);
  useEffect(() => { if (!writing) return; looking.add(id); return () => { looking.delete(id); }; }, [id, writing]);
  // It looks again by itself, a while after the last look came back, so a slow answer is never cut off by the next.
  useEffect(() => { if (!waiting || loading) return; const next = setTimeout(() => { if (AppState.currentState !== 'background') void refresh(); }, 6000); return () => clearTimeout(next); }, [waiting, loading, data, refresh]);
  // Its name often only comes with the script. It keeps the one it had until the page is the script's.
  const named = useRef(''), failed = useRef(false);
  if (display && now !== 'out') named.current = display.title;
  if (!loading) failed.current = !!error;
  const video = useMemo(() => { if (!sourceUrl) return null; const all = savedVideos(data, [], process.env.EXPO_PUBLIC_LOCAL_TEST === '1'); return all.find(v => v.url === sourceUrl) ?? null; }, [data, sourceUrl]);
  return <Screen onRefresh={() => void refresh()} refreshing={loading && !!data} title="Script" header={<View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}><Back label="Back" onPress={() => { const out = () => sent === '1' ? openPage(router, 'home') : router.canGoBack() ? router.back() : router.dismissTo('/'); if (dirty) Alert.alert('leave without saving?', 'What you changed in this script will be gone.', [{ text: 'keep editing', style: 'cancel' }, { text: 'leave', style: 'destructive', onPress: out }]); else out(); }} /></View>} footer={job?.status === 'done' && !editing && !writing ? <View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 8 }}><RecordScriptButton job={job} title={scriptTitle(job,data)}/></View> : undefined}>
    <Stack.Screen options={{ gestureEnabled: !dirty && sent !== '1' }}/>
    {!job && !error && (data && !early ? <Moment mood="curious" title="This script isn’t here" detail="It may have been removed, or it’s on another account." /> : <Moment making title="Getting your script" />)}
    <ErrorText message={writing ? actionError : error || actionError} />
    {job && <>
      <View style={{ gap: 10 }}>
        <Text own accessibilityRole="header" style={styles.h1}>{named.current}</Text>
        {display!.example && <View style={[styles.pill, { borderRadius: 0 }]}><Text style={styles.pillText}>example script, not written by ai</Text></View>}
      </View>
      {writing ? <WritingScript of={video} rows={now === 'out' ? rows : null} trouble={failed.current} onDone={() => setWatch('over')} /> : <>
      {job.status === 'error' && <Moment mood="tired" title={job.retrying && !job.mobile ? 'trying that again' : 'that one didn’t work'}
        detail={job.mobile ? jobMessage(job.note) : job.noteKind && job.note ? job.note : job.retrying ? 'Nothing to do. We’re already on it.' : 'We couldn’t write a script from this video.'}>
        {canRetryJob(job) && job.mobile === true && <Button label={busy ? 'Trying again' : 'Try again'} busy={busy} disabled={busy} onPress={() => {
          setBusy(true); setActionError(null);
          void mobileApi(client!,session.user.id).retry(job.id).then(refresh).catch(e=>setActionError(e.message)).finally(()=>setBusy(false));
        }} />}
        {!job.retrying && !(canRetryJob(job) && job.mobile === true) && (canRetryJob(job) && sourceUrl
          ? <Button label="Try again" onPress={() => router.push({ pathname: '/create', params: { url: sourceUrl!, ...(job.brandId ? { brand: job.brandId } : {}) } })}/>
          : <Button label="Try another video" onPress={() => router.push('/script')}/>)}
      </Moment>}
      {job.status === 'done' && sections.length === 0 && <Moment mood="curious" title="no words in this one" detail="We didn’t find anything spoken or written in the video."><Button label="Try another video" onPress={() => router.push('/script')}/></Moment>}
      {editing ? <CloudScriptEditor key={session.user.id+job.id} owner={session.user.id} id={job.id} onSaved={refresh} onDirty={setDirty} onClose={()=>setEditing(false)}/>
        : <View style={{ gap: 30 }}>{sections.map(({ title, lines }, at) => {
          const [label, timing] = title.split(' · ');
          return <View key={title} style={{ gap: 9 }}>
            <View accessible accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 11, height: 11, borderRadius: 0, backgroundColor: beatColors[at % beatColors.length] }} />
              <Text style={styles.kicker}>{label}</Text>{timing && <Text style={styles.mono}>{timing}</Text>}
            </View>
            {lines.map((line, index) => <Line key={index} line={line} caption={label === 'Caption'} />)}
          </View>;
        })}</View>}
      {job.status === 'done' && !editing && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!!sections.length && <Button secondary compact label={copied ? 'Copied' : 'Copy script'} onPress={() => {
          void Clipboard.setStringAsync(sections.map(s=>s.title+'\n'+s.lines.join('\n')).join('\n\n')).then(ok=>{if(ok)setCopied(true);else setActionError('Couldn’t copy this script.');}).catch(()=>setActionError('Couldn’t copy this script.'));
        }} />}
        {job.brandId && original!=='1' && originalScript(owned!) && <Button secondary compact label="The original version" onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:job.id,original:'1'}})}/>}
        {job.brandId && job.adaptation && job.mobile !== true && <Button secondary compact label="Edit script" onPress={()=>setEditing(true)}/>}
      </View>}
      <View style={{ gap: 10 }}>
        {(source || job.brandName || job.format?.name) && <Disclosure label="Where it came from" detail={job.brandName ? 'The video and brand behind it' : 'The video behind it'}><View style={styles.spread}>
          {job.brandName && <Text own style={styles.body}>{brandDisplay({ id: job.brandId || '', name: job.brandName })}</Text>}
          {job.format?.name && <Text own style={styles.dim}>{job.format.name}</Text>}
          {source && <Text own selectable style={styles.dim}>{source}</Text>}
          {sourceUrl && <Button secondary label="Watch the original" onPress={() => { void Linking.openURL(sourceUrl!).catch(() => setActionError('Couldn’t open that video.')); }} />}
        </View></Disclosure>}
        {campaign && <Disclosure label="The brief behind it" detail={campaign.notice}><View style={styles.spread}>
          {campaign.rows.map(field=><Text own key={field.key} selectable style={styles.dim}><Text style={[styles.dim, { fontWeight: '600' }]}>{field.label} </Text>{field.value}</Text>)}
          <More label="Record details"><View style={styles.spread}>
            <Text own selectable style={styles.mono}>Campaign {campaign.campaignId||'unavailable'} · concept {campaign.ideaId||'unavailable'}</Text>
            <Text own selectable style={styles.mono}>Source SHA-256 {campaign.sourceSha256}</Text>
          </View></More>
        </View></Disclosure>}
        <Feedback key={session.user.id+job.id} owner={session.user.id} generationId={job.id} modelVersion={typeof job.modelVersion==='string'?job.modelVersion:undefined} stage="script"/>
      </View>
      {job.mobile === true && job.status === 'done' && <Pressable accessibilityRole="button" accessibilityLabel="Report an unsafe or inappropriate script" style={{ minHeight: 44, justifyContent: 'center' }} onPress={()=>Alert.alert('Report this script?', 'Our team will look at it. Don’t film anything unsafe.',[{text:'Cancel',style:'cancel'},{text:'Report',onPress:()=>void mobileApi(client!,session.user.id).report(job.id,'Creator flagged unsafe or inappropriate output').then(()=>Alert.alert('Report received')).catch(e=>setActionError(e.message))}])}><Text style={styles.dim}>Report this script</Text></Pressable>}
      </>}
    </>}
  </Screen>;
}
