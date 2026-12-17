import {Feedback} from '../../../src/Feedback';
import {templateContext} from '../../../../shared/campaign';
import {originalScript} from '../../../../shared/product';
import {RecordScriptButton} from '../../../src/studio/RecordScriptButton';
import { CloudScriptEditor } from '../../../src/CloudScriptEditor';
import { Text } from '../../../src/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Alert, Linking, Pressable, View } from 'react-native';
import { canRetryJob, entries, scriptSections, scriptTitle, statusLabel } from '../../../src/contracts';
import { useSession } from '../../../src/auth';
import { mobileApi, jobMessage } from '../../../src/jobs';
import { client } from '../../../src/native-client';
import { useLibrary } from '../../../src/library';
import { brandDisplay, scriptDisplay } from '../../../src/script-display';
import { videoUrl } from '../../../src/video-url';
import { Back, Button, Disclosure, ErrorText, Screen, styles } from '../../../src/ui';

export default function ScriptDetail() {
  const { id, original } = useLocalSearchParams<{ id: string; original?: string }>();
  const router = useRouter();
  const session = useSession()!;
  const [actionError, setActionError] = useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [editing,setEditing]=useState(false);
  const { data, error, loading, refresh } = useLibrary();
  const owned = entries(data).find((entry) => entry.id === id);
  const job = owned && original==='1' ? originalScript(owned)??undefined : owned;
  const sections = job ? scriptSections(job) : [];
  const campaign=templateContext(job);
  const source = job?.sourceUrl || (Array.isArray(data?.library) ? data.library.find(item => item.id === job?.libraryId)?.url : undefined);
  let sourceUrl: string | undefined;
  try { if (source) sourceUrl = videoUrl(source); } catch { /* Unrecognized legacy sources remain text, never arbitrary links. */ }
  return <Screen footer={job?.status === 'done' && !editing ? <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}><RecordScriptButton job={job} title={scriptTitle(job,data)}/><Text style={[styles.dim, { textAlign: 'center', fontSize: 12 }]}>Script → Record → Edit → Export</Text></View> : undefined}>
    <View style={styles.bar}>
      <Back onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
      <Button secondary compact label={loading ? 'Refreshing…' : 'Refresh'} disabled={loading} onPress={() => void refresh()} />
    </View>
    <Text accessibilityRole="header" style={styles.h1}>{job ? scriptDisplay(job, scriptTitle(job, data)).title : 'Script'}</Text>
    {job && scriptDisplay(job, scriptTitle(job, data)).example && <View style={styles.pill}><Text style={styles.pillText}>Example script · not AI-generated</Text></View>}
    <ErrorText message={error || actionError} />
    {!job && !error && <Text style={styles.dim}>{data ? 'This script isn’t in your library.' : 'Loading script…'}</Text>}
    {job && <>
      {campaign&&<Disclosure label="Campaign brief snapshot" detail={campaign.notice}><View style={styles.spread}><Text selectable style={styles.mono}>Campaign {campaign.campaignId||'unavailable'} · concept {campaign.ideaId||'unavailable'}</Text>{campaign.rows.map(field=><Text key={field.key} selectable style={styles.dim}>{field.label}: {field.value}</Text>)}<Text selectable style={styles.mono}>Source SHA-256 {campaign.sourceSha256}</Text></View></Disclosure>}
      {(source || job.brandName || job.format?.name) && <Disclosure label="Source & brand" detail={job.brandName ? brandDisplay({id:job.brandId||'',name:job.brandName}) : 'Original reference'}><View style={styles.spread}>
        {job.brandName && <Text style={styles.kicker}>{brandDisplay({ id: job.brandId || '', name: job.brandName })}</Text>}
        {job.format?.name && <Text style={styles.dim}>{job.format.name}</Text>}
        {source && <Text selectable style={styles.dim}>{source}</Text>}
        {sourceUrl && <Button secondary label="Open original video" onPress={() => { void Linking.openURL(sourceUrl!).catch(() => setActionError('Couldn’t open this source.')); }} />}
      </View></Disclosure>}
      {(job.status !== 'done' || sections.length === 0) && <View style={styles.card} accessibilityLiveRegion="polite">
        <Text style={styles.kicker}>{statusLabel(job)}</Text>
        {job.status === 'queued' && <Text style={styles.body}>Waiting for the worker. Check your library later.</Text>}
        {job.status === 'running' && <Text style={styles.body}>Your script is being prepared.</Text>}
        {job.status === 'error' && <Text style={styles.body}>
          {job.mobile ? jobMessage(job.note) : job.noteKind && job.note ? job.note : job.retrying ? 'We’ll try again automatically.' : 'This script couldn’t be completed.'}
        </Text>}
        {canRetryJob(job) && job.mobile === true && <Button label={busy ? 'Retrying…' : 'Retry processing'} disabled={busy} onPress={() => {
          setBusy(true); setActionError(null);
          void mobileApi(client!,session.user.id).retry(job.id).then(refresh).catch(e=>setActionError(e.message)).finally(()=>setBusy(false));
        }} />}
        {job.status === 'done' && sections.length === 0 && <Text style={styles.dim}>There is no script text available for this video.</Text>}
      </View>}
      <View style={styles.bar}>
      {!!sections.length && <Button secondary label={copied ? 'Copied' : 'Copy script'} onPress={() => {
        void Clipboard.setStringAsync(sections.map(s=>s.title+'\n'+s.lines.join('\n')).join('\n\n')).then(ok=>{if(ok)setCopied(true);else setActionError('Couldn’t copy this script.');}).catch(()=>setActionError('Couldn’t copy this script.'));
      }} />}
      {job.status === 'done' && job.brandId && job.adaptation && job.mobile !== true && !editing && <Button secondary label="Edit cloud script" onPress={()=>setEditing(true)}/>}
      </View>
      {editing && <CloudScriptEditor key={session.user.id+job.id} owner={session.user.id} id={job.id} onSaved={refresh} onClose={()=>setEditing(false)}/>}
      {job.status === 'done' && <Text style={styles.dim}>Studio edits stay on this iPhone. Cloud edits update your web library.</Text>}
      <Feedback key={session.user.id+job.id} owner={session.user.id} generationId={job.id} modelVersion={typeof job.modelVersion==='string'?job.modelVersion:undefined} stage="script"/>
      {sections.map(({ title, lines }) => <View key={title} style={{gap:10,paddingVertical:12,borderBottomWidth:1,borderBottomColor:'#ffffff14'}}>
        <Text accessibilityRole="header" style={[styles.kicker,{fontSize:15}]}>{title.split(' · ')[0]}{title.includes(' · ') && <Text style={[styles.mono, { fontWeight: '400' }]}> · {title.split(' · ').slice(1).join(' · ')}</Text>}</Text>
        {lines.map((line, index) => <Text key={index} selectable style={styles.body}>{line}</Text>)}
      </View>)}
      {job.mobile === true && job.status === 'done' && <Pressable accessibilityRole="button" accessibilityLabel="Report an unsafe or inappropriate script" style={{ minHeight: 44, justifyContent: 'center' }} onPress={()=>Alert.alert('Report script?', 'The support team will review this script. Do not use unsafe output.',[{text:'Cancel',style:'cancel'},{text:'Report',onPress:()=>void mobileApi(client!,session.user.id).report(job.id,'Creator flagged unsafe or inappropriate output').then(()=>Alert.alert('Report received')).catch(e=>setActionError(e.message))}])}><Text style={styles.dim}>Report this script</Text></Pressable>}
    </>}
  </Screen>;
}
