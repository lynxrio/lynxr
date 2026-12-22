import {creationDraft} from '../../src/creation-draft';
import {DirectCaptureButton} from '../../src/studio/DirectCaptureButton';
import { generationConsentText } from '../../../shared/product';
import { analytics } from '../../src/analytics';
import { Text, Field as TextInput } from '../../src/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Switch, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { shareInbox } from '../../modules/lynxr-share-inbox';
import type { SharedLink } from '../../modules/lynxr-share-inbox';
import { useSession } from '../../src/auth';
import { useLibrary } from '../../src/library';
import { ownedBrands, submissionOutbox } from '../../src/jobs';
import type { Snapshot, Submission } from '../../src/jobs';
import { backendUrl, client, storage } from '../../src/native-client';
import { creatorQueueAvailable } from '../../src/environment';
import { productApi } from '../../src/product-api';
import { videoUrl } from '../../src/video-url';
import { brandDisplay } from '../../src/script-display';
import { Back, Button, ErrorText, JourneySteps, LoadingCard, Screen, styles } from '../../src/ui';

export default function Create() {
  const owner=useSession()!.user.id;
  return <CreatorRequest key={owner} owner={owner}/>;
}

function CreatorRequest({owner}:{owner:string}) {
  const router = useRouter();
  const input = useLocalSearchParams<{ url?: string; brand?: string; addBrand?: string }>();
  const { data, refresh, loading, error:libraryError } = useLibrary();
  const api = useMemo(() => productApi(client!, owner), [owner]);
  const draftStore=useMemo(()=>creationDraft(storage,owner),[owner]);
  const restoredDraft=useRef(false);
  const outbox = useMemo(() => submissionOutbox(storage, owner), [owner]);
  const snapshot = data?.mobile as Snapshot | undefined;
  const generationUnavailable = !creatorQueueAvailable(backendUrl,process.env.EXPO_PUBLIC_LOCAL_TEST === '1',process.env.EXPO_PUBLIC_CREATOR_QUEUE_RELEASE === 'reviewed-v1');
  const brands = useMemo(()=>ownedBrands(data?.brands),[data?.brands]);
  // Navigation pre-fills fields only. Rights consent and confirmation remain explicit.
  const [url, setUrl] = useState(typeof input.url === 'string' ? input.url : '');
  const [brand, setBrand] = useState(brands.some(b => b.id === input.brand) ? input.brand! : '');
  const selectedBrand = brands.find(b => b.id === brand);
  const [consent, setConsent] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [pending, setPending] = useState<Submission | null>(null);
  const [shared, setShared] = useState<SharedLink[]>([]);
  const [selectedShare, setSelectedShare] = useState<string | null>(null);
  const [draftSaved,setDraftSaved]=useState(false);
  useEffect(()=>setDraftSaved(false),[url,brand]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring,setRestoring] = useState(true);
  const prefill = useRef('');
  const lock = useRef(false), active = useRef(false), ownerRef = useRef(owner);
  ownerRef.current = owner;
  const isCurrent = () => active.current && ownerRef.current === owner;
  useEffect(() => {active.current=true;return()=>{active.current=false;};},[owner]);
  useEffect(()=>{
    const key=owner+':'+String(input.brand||'');
    if(loading || prefill.current===key)return;
    prefill.current=key;
    if(!pending && brands.some(b=>b.id===input.brand))setBrand(input.brand!);
  },[loading,brands,input.brand,pending,owner]);
  useEffect(() => {
    let current = true;
    async function restore() {
      if(current)setRestoring(true);
      try {
        const [links, saved, draft] = await Promise.all([shareInbox.list(owner), outbox.load(), draftStore.load()]);
        if (!current || lock.current) return;
        setShared(links);
        if(!saved&&!restoredDraft.current&&draft&&typeof input.url!=='string'){setUrl(draft.url);setBrand(draft.brand);}
        restoredDraft.current=true;
        if (saved) { setPending(saved); setUrl(saved.url); setBrand(saved.brand); setConsent(true); setConfirmed(saved.url); }
      } catch { if (current) setError('Couldn’t restore saved links. Try again after unlocking your phone.'); }
      finally {if(current)setRestoring(false);}
    }
    void restore();
    const listener = AppState.addEventListener('change', s => { if (s === 'active') void restore(); });
    return () => { current = false; listener.remove(); };
  }, [owner, outbox,draftStore]);
  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await action(); } catch (e) { if(isCurrent())setError(e instanceof Error ? e.message : 'Couldn’t complete this request.'); }
    finally { lock.current = false; if(isCurrent())setBusy(false); }
  }
  function confirm() {
    void perform(async()=>{const canonical=videoUrl(url);await draftStore.save(canonical,brand);if(isCurrent())setConfirmed(canonical);});
  }
  async function send() {
    if (!confirmed || !consent) return;
    const s = pending ?? { id: randomUUID(), userId: owner, url: confirmed, brand, consent: true as const, contract:'creator-v1' as const };
    if(generationUnavailable)throw new Error("Generation is awaiting release verification.");
    await outbox.save(s);
    if(!isCurrent())return;
    setPending(s);
    if (selectedShare) await shareInbox.acknowledge(selectedShare, owner);
    const id = await api.submit(s);
    if(!isCurrent())return;
    analytics.capture(owner, { event: 'mobile_generation_acknowledged', kind: s.brand ? 'brand' : 'original' });
    await outbox.clear();
    await draftStore.clear();
    if(!isCurrent())return;
    setPending(null);
    await refresh();
    if(!isCurrent())return;
    router.replace({ pathname: '/scripts/[id]', params: { id } });
  }
  return <Screen scrollKey={confirmed?'review':'source'}>
    <Back onPress={() => router.replace('/')} />
    <Text accessibilityRole="header" style={styles.h1}>New script</Text>
    <DirectCaptureButton key={owner}/>
    <Button secondary label={draftSaved?"Inspiration draft saved":"Save inspiration draft"} disabled={busy||restoring||!url.trim()||!!pending} onPress={()=>void perform(async()=>{await draftStore.save(url,brand);if(isCurrent()){setDraftSaved(true);setError(null);}})}/>
    <JourneySteps steps={['Reference','Review','Script']} current={confirmed?1:0}/>
    <ErrorText message={error || libraryError} />
    {(loading || restoring) && <LoadingCard label="Loading your cloud workspace and saved request…"/>}
    {generationUnavailable && <Text style={styles.dim}>Generation is awaiting release verification. Your saved scripts and local recordings remain available.</Text>}
    {pending && pending.contract!=='creator-v1' && <ErrorText message="This saved request uses the older generation service. It remains on this device. Check its status before starting a new request."/>}
    {shared.map(link => <View key={link.id} style={styles.card}>
      <Text selectable style={styles.dim}>{link.url}</Text>
      {!link.owner && <Text style={styles.dim}>Shared while signed out. Confirm this is intended for your current account.</Text>}
      <Button secondary label="Use shared link" disabled={!!pending || busy || restoring} onPress={() => { setUrl(link.url); setSelectedShare(link.id); setConfirmed(null); setConsent(false); }} />
      <Button secondary label="Discard shared link" disabled={busy} onPress={() => void perform(async () => { await shareInbox.acknowledge(link.id, owner); setShared(await shareInbox.list(owner)); })} />
    </View>)}
    {!confirmed && <>
    <Text style={styles.kicker}>Reference video</Text>
    <Text style={styles.dim}>Start with an Instagram Reel or TikTok you have permission to use.</Text>
    <TextInput accessibilityLabel="Video URL" placeholder="Paste a video link…" style={styles.input} value={url} autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy && !pending && !restoring} onChangeText={v => { setUrl(v); setConfirmed(null); setConsent(false); }} />
    <Text style={styles.h2}>Intended brand</Text>
    <Button secondary label={brand === '' ? '✓ Original script (no brand)' : 'Original script (no brand)'} disabled={!!pending || busy || restoring} onPress={() => { setBrand(''); setConfirmed(null); setConsent(false); }} />
    {brands.map(b => <Button key={b.id} secondary label={`${brand === b.id ? '✓ ' : ''}${brandDisplay(b)}`} disabled={!!pending || busy || restoring} onPress={() => { setBrand(b.id); setConfirmed(null); setConsent(false); }} />)}
    {!pending && <Button secondary compact label="Manage cloud brands" disabled={busy} onPress={()=>router.push('/brands')}/>}
    </>}
    {!confirmed && <Button label="Review source and brand" disabled={!url || busy} onPress={confirm} />}
    {confirmed && <View style={styles.card}>
      <Text style={styles.h2}>Confirm generation</Text>
      <Text selectable style={styles.body}>{confirmed}</Text>
      <Text style={styles.body}>{selectedBrand ? brandDisplay(selectedBrand) : brand ? 'Brand unavailable — refresh your cloud brands' : 'Original script • no brand'}</Text>
      <Text style={styles.dim}>Your allowance is checked before processing. A queued request is not a finished script.</Text>
    <View style={styles.spread}>
      <Text style={styles.body}>{generationConsentText}</Text>
      <Switch accessibilityLabel="Content rights and AI processing consent" value={consent} disabled={busy || !!pending} onValueChange={setConsent} />
    </View>

      {pending && <Text style={styles.dim}>A saved request is awaiting confirmation from the server. Retry it to recover the original job.</Text>}
      <Button busy={busy} label={busy ? 'Sending…' : pending ? 'Recover saved submission' : 'Generate script'} disabled={generationUnavailable || loading || restoring || !!libraryError || busy || !consent || !!brand && !selectedBrand || !!snapshot?.deletionPending || !!pending && pending.contract!=='creator-v1'} onPress={() => void perform(send)} />
      {pending && <Button secondary label="Forget saved request" disabled={busy} onPress={() => Alert.alert('Forget this recovery request?', 'The server may already have accepted it. Refresh your library before making another request. Matching source and brand are deduplicated by the server.', [{text:'Keep request',style:'cancel'},{text:'Forget',onPress:() => void perform(async()=>{await outbox.clear();setPending(null);setConfirmed(null);await refresh();})}])} />}
      {!pending && <Button secondary label="Edit request" disabled={busy} onPress={() => setConfirmed(null)} />}
    </View>}
  </Screen>;
}
