import {creationDraft} from '../../src/creation-draft';
import {DirectCaptureButton} from '../../src/studio/DirectCaptureButton';
import { generationConsentText } from '../../../shared/product';
import { analytics } from '../../src/analytics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, View } from 'react-native';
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
import { Back, Button, color, ErrorText, Field, LoadingCard, Moment, Screen, styles, Text } from '../../src/ui';
import { Agree, Choice, flowStyles } from '../../src/redesign/ui';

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
  const [sending, setSending] = useState(false);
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
      } catch { if (current) setError('We couldn’t open your saved links. Unlock your phone and try again.'); }
      finally {if(current)setRestoring(false);}
    }
    void restore();
    const listener = AppState.addEventListener('change', s => { if (s === 'active') void restore(); });
    return () => { current = false; listener.remove(); };
  }, [owner, outbox,draftStore]);
  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await action(); } catch (e) { if(isCurrent())setError(e instanceof Error ? e.message : 'That didn’t work. Try again.'); }
    finally { lock.current = false; if(isCurrent())setBusy(false); }
  }
  function confirm() {
    void perform(async()=>{const canonical=videoUrl(url);await draftStore.save(canonical,brand);if(isCurrent())setConfirmed(canonical);});
  }
  async function send() {
    if (!confirmed || !consent) return;
    const s = pending ?? { id: randomUUID(), userId: owner, url: confirmed, brand, consent: true as const, contract:'creator-v1' as const };
    if(generationUnavailable)throw new Error('Script writing isn’t on in this version yet.');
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
  const locked = !!pending || busy || restoring, oldPending = !!pending && pending.contract !== 'creator-v1';
  const pickBrand = (id: string) => { setBrand(id); setConfirmed(null); setConsent(false); };
  async function write() { setSending(true); try { await send(); } finally { if (isCurrent()) setSending(false); } }
  if (sending) return <Screen contentStyle={{ justifyContent: 'center' }}><Moment title="Writing your script" detail="Sending your video over." /></Screen>;
  return <Screen scrollKey={confirmed?'review':'source'} onRefresh={() => void refresh()} refreshing={loading && !!data}
    header={<View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}><Back label={confirmed && !pending ? 'Back to your link' : 'Back to home'} disabled={busy} onPress={() => confirmed && !pending ? setConfirmed(null) : router.dismissTo('/')} /></View>}
    footer={<View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 8, gap: 4 }}>
      {!confirmed ? <Button label="Use this video" disabled={!url.trim() || busy || restoring} onPress={confirm} />
        : <Button busy={busy} label={pending ? 'Try again' : 'Write my script'} disabled={generationUnavailable || loading || restoring || !!libraryError || busy || !consent || !!brand && !selectedBrand || !!snapshot?.deletionPending || oldPending} onPress={() => void perform(write)} />}
      {pending && <Button quiet label="Forget this one" disabled={busy} onPress={() => Alert.alert('forget this one?', 'We may already be writing it. Check your library before you send the same video again. The same video and brand won’t be written twice.', [{text:'keep it',style:'cancel'},{text:'forget',onPress:() => void perform(async()=>{await outbox.clear();setPending(null);setConfirmed(null);await refresh();})}])} />}
    </View>}>
    <Text accessibilityRole="header" style={styles.h1}>{pending ? 'Let’s pick this back up' : confirmed ? 'Ready to write?' : 'Paste a video you like'}</Text>
    <ErrorText message={error || libraryError} />
    {(loading && !data || restoring) && <LoadingCard label="Getting your brands and links…"/>}
    {generationUnavailable && <Text style={styles.dim}>Script writing isn’t on in this version yet. Your saved scripts and videos still work.</Text>}
    {snapshot?.deletionPending && <Text style={styles.dim}>Your account is being deleted, so new scripts are off.</Text>}
    {oldPending && <ErrorText message="An older version of the app saved this one. It’s still on this phone. Check your library before you start over."/>}
    {!confirmed ? <>
      <View style={{ gap: 8 }}>
        <Field accessibilityLabel="Video link" placeholder="paste a tiktok or reel link" style={{ minHeight: 60, borderRadius: 30, paddingHorizontal: 22 }} value={url} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={() => { if (url.trim()) confirm(); }} editable={!locked} onChangeText={v => { setUrl(v); setConfirmed(null); setConsent(false); }} />
        <Text style={styles.dim}>Works with tiktok videos and instagram reels. Use ones you have permission to use.</Text>
      </View>
      {shared.length > 0 && <View>
        <Text style={styles.kicker}>You shared these</Text>
        {shared.map(link => <View key={link.id} style={{ paddingVertical: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: color.edge }}>
          <Text own selectable numberOfLines={2} style={styles.body}>{link.url}</Text>
          {!link.owner && <Text style={styles.dim}>Shared while you were signed out. Make sure it’s meant for this account.</Text>}
          <View style={flowStyles.row}>
            <Button secondary compact label="Use this one" accessibilityLabel="Use shared link" disabled={locked} onPress={() => { setUrl(link.url); setSelectedShare(link.id); setConfirmed(null); setConsent(false); }} />
            <Button quiet compact label="Remove" accessibilityLabel="Remove shared link" disabled={busy} onPress={() => void perform(async () => { await shareInbox.acknowledge(link.id, owner); setShared(await shareInbox.list(owner)); })} />
          </View>
        </View>)}
      </View>}
      <View style={{ gap: 10 }}>
        <Text style={styles.kicker}>Who’s it for?</Text>
        <View style={flowStyles.row}>
          <Choice label="Just me" selected={brand === ''} disabled={locked} onPress={() => pickBrand('')} />
          {brands.map(b => <Choice key={b.id} own label={brandDisplay(b)} selected={brand === b.id} disabled={locked} onPress={() => pickBrand(b.id)} />)}
        </View>
        {!pending && <View style={{ alignItems: 'flex-start', marginLeft: -16 }}><Button quiet compact label={brands.length ? 'Edit brands' : 'Add a brand'} disabled={busy} onPress={()=>router.push('/brands')}/></View>}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 4 }}>
        <DirectCaptureButton key={owner}/>
        {!!url.trim() && !pending && <Button quiet label={draftSaved?'Saved for later':'Save for later'} disabled={busy||restoring||draftSaved} onPress={()=>void perform(async()=>{await draftStore.save(url,brand);if(isCurrent()){setDraftSaved(true);setError(null);}})}/>}
      </View>
    </> : <>
      <View style={{ gap: 6 }}>
        <Text own selectable style={styles.body}>{confirmed}</Text>
        <Text style={styles.dim}>{selectedBrand ? <>For <Text own style={styles.dim}>{brandDisplay(selectedBrand)}</Text></> : brand ? 'We can’t find that brand. Pull down to refresh, or go back and pick another.' : 'For you, no brand'}</Text>
      </View>
      {pending && <Text style={styles.dim}>We sent this one but didn’t hear back. Try again and we’ll pick up the same script.</Text>}
      <Agree label="Content rights and AI processing consent" value={consent} disabled={busy || !!pending} onChange={setConsent}>{generationConsentText}</Agree>
      <Text style={styles.dim}>We check that you have a script left on your plan first.</Text>
    </>}
  </Screen>;
}
