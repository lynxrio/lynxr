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
import { keepBrand, lastBrand, pastedVideo } from '../../src/pasted';
import { PasteButton } from '../../src/redesign/PasteButton';
import { backFrom } from '../../src/redesign/creative';
import { Picked } from '../../src/redesign/Picked';
import { Back, Button, color, ErrorText, LoadingCard, Screen, styles, Text } from '../../src/ui';
import { Agree, Choice, flowStyles } from '../../src/redesign/ui';

export default function Create() {
  const owner=useSession()!.user.id;
  return <CreatorRequest key={owner} owner={owner}/>;
}

/** Long enough to see which video it is and stop it. */
const count = 3;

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
  // A link fills this page in and nothing more. Writing starts only after they tick the box themselves, every time.
  const given = typeof input.url === 'string' ? pastedVideo(input.url) : null;
  const [url, setUrl] = useState(given ?? '');
  const [brand, setBrand] = useState(brands.some(b => b.id === input.brand) ? input.brand! : '');
  const selectedBrand = brands.find(b => b.id === brand);
  const [consent, setConsent] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(given);
  // Seconds until it starts. null: it is waiting for a tap.
  const [left, setLeft] = useState<number | null>(null);
  const [pending, setPending] = useState<Submission | null>(null);
  const [shared, setShared] = useState<SharedLink[]>([]);
  const [selectedShare, setSelectedShare] = useState<string | null>(null);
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
        if(!saved&&!restoredDraft.current&&draft&&!given){setUrl(draft.url);setBrand(draft.brand);}
        restoredDraft.current=true;
        if (saved) { setPending(saved); setUrl(saved.url); setBrand(saved.brand); setConsent(true); setConfirmed(saved.url); setLeft(null); }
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
  // Filled in from last time, unless they came here for a brand or have already picked one.
  const chose = useRef(!!input.brand);
  useEffect(() => { if (chose.current || !brands.length) return; void lastBrand(owner).then(id => { if (isCurrent() && !chose.current && !pending && brands.some(b => b.id === id)) { chose.current = true; setBrand(id!); } }); }, [owner, brands, pending]);
  /** One video at a time. It is kept as a draft until it is sent, so stopping never loses it. */
  function pick(next: string, share: string | null = null) {
    if (lock.current || pending) return;
    setUrl(next); setSelectedShare(share); setConfirmed(next); setError(null); setConsent(false); setLeft(null);
  }
  useEffect(() => { if (confirmed && !pending) void draftStore.save(confirmed, brand).catch(() => {}); }, [confirmed, brand, pending, draftStore]);
  // An older one that never got through goes first. The video they came with is up right after.
  const later = pending && given && given !== pending.url ? given : null;
  const bring = (next: string) => { setUrl(next); setConfirmed(next); setConsent(false); setLeft(null); };
  async function send(seen: Promise<unknown>) {
    if (!confirmed || !consent) return;
    const s = pending ?? { id: randomUUID(), userId: owner, url: confirmed, brand, consent: true as const, contract:'creator-v1' as const };
    if(generationUnavailable)throw new Error('Script writing isn’t on in this version yet.');
    await outbox.save(s);
    if(!isCurrent())return;
    setPending(s);
    if (selectedShare) await shareInbox.acknowledge(selectedShare, owner);
    const id = await api.submit(s);
    // It got through, so it is not waiting anymore, wherever they are by now.
    await outbox.clear();
    if (!later) await draftStore.clear();
    if(!isCurrent())return;
    analytics.capture(owner, { event: 'mobile_generation_acknowledged', kind: s.brand ? 'brand' : 'original' });
    await keepBrand(owner, s.brand);
    if(!isCurrent())return;
    setPending(null);
    await Promise.all([refresh(), seen]);
    if(!isCurrent())return;
    if (later) { setSending(false); bring(later); return; }
    router.replace({ pathname: '/scripts/[id]', params: { id, sent: '1' } });
  }
  const locked = !!pending || busy || restoring, oldPending = !!pending && pending.contract !== 'creator-v1';
  // The same video for the same brand is never written twice, so say so before it looks like a new one.
  const had = useMemo(() => confirmed && !pending ? (data?.adaptations ?? []).find(a => { if (!a || a.status === 'error' || (a.brandId || '') !== brand) return false; try { return videoUrl(a.sourceUrl ?? '') === confirmed; } catch { return false; } }) ?? null : null, [confirmed, pending, data, brand]);
  const blocked = generationUnavailable || loading || restoring || !data || busy || !!brand && !selectedBrand || !!snapshot?.deletionPending || oldPending;
  // Choosing who it's for takes longer than three seconds, so it stops counting and waits.
  const pickBrand = (id: string) => { chose.current = true; setBrand(id); setLeft(null); };
  const stop = () => { setLeft(null); setConsent(false); setConfirmed(null); setError(null); };
  // Ticking the box is the go. Unticking it stops.
  const tick = (yes: boolean) => { setConsent(yes); setLeft(yes ? count : null); };
  // It stays on lynxr taking the video in until the script page opens, and never flashes past.
  async function write() {
    setSending(true); const seen = new Promise(done => setTimeout(done, 1100));
    try { await send(seen); } catch (e) { if (isCurrent()) setSending(false); throw e; }
  }
  const start = useRef(() => {});
  start.current = () => { setLeft(null); void perform(write); };
  const ticking = left !== null && !!confirmed && !pending && !had && consent && !blocked;
  useEffect(() => {
    if (!ticking) return;
    const t = setTimeout(() => { if (left! > 1) setLeft(left! - 1); else start.current(); }, 1000);
    return () => clearTimeout(t);
  }, [ticking, left]);
  const paste = (text: string) => { const next = pastedVideo(text); if (!next) return false; pick(next); return true; };
  if (sending) return <Screen contentStyle={{ justifyContent: 'center', gap: 22 }}><Picked url={confirmed ?? url} going/><View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 4 }}><Text accessibilityRole="header" style={styles.h1}>Writing your script</Text><Text style={styles.dim}>Sending your video over.</Text></View></Screen>;
  return <Screen title="Script" scrollKey={confirmed?'picked':'source'} onRefresh={() => void refresh()} refreshing={loading && !!data}
    header={<View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}><Back label="Back" disabled={busy} onPress={() => { setLeft(null); if (router.canGoBack()) router.back(); else backFrom(router); }} /></View>}
    footer={<View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 8, gap: 4 }}>
      {!confirmed ? <DirectCaptureButton key={owner}/>
        : had ? <Button label="Open it" onPress={() => router.replace({ pathname: '/scripts/[id]', params: { id: had.id } })}/>
        : ticking ? <Button label={`Starting in ${left}`} accessibilityLabel="Start now" onPress={() => start.current()}/>
        : <Button busy={busy} label={pending ? 'Try again' : 'Write my script'} disabled={blocked || !consent} onPress={() => start.current()}/>}
      {confirmed && !pending && <Button quiet label={had ? 'Paste another' : 'Cancel'} disabled={busy} onPress={stop}/>}
      {pending && <Button quiet label="Forget this one" disabled={busy} onPress={() => Alert.alert('forget this one?', 'We may already be writing it. Check your library before you send the same video again. The same video and brand won’t be written twice.', [{text:'keep it',style:'cancel'},{text:'forget',onPress:() => void perform(async()=>{await outbox.clear();setPending(null);if(later)bring(later);else setConfirmed(null);await refresh();})}])} />}
    </View>}>
    <Text accessibilityRole="header" style={styles.h1}>{pending ? 'Let’s pick this back up' : had ? 'You already have this one' : confirmed ? 'Got it' : 'Copy a video you like'}</Text>
    <ErrorText message={error || (data ? null : libraryError)} />
    {!data && !loading && !!libraryError && <Button secondary label="Try again" onPress={() => void refresh()}/>}
    {(loading && !data || restoring) && <LoadingCard label="Getting your brands and links…"/>}
    {generationUnavailable && <Text style={styles.dim}>Script writing isn’t on in this version yet. Your saved scripts and videos still work.</Text>}
    {snapshot?.deletionPending && <Text style={styles.dim}>Your account is being deleted, so new scripts are off.</Text>}
    {oldPending && <ErrorText message="An older version of the app saved this one. It’s still on this phone. Check your library before you start over."/>}
    {!confirmed ? <>
      <PasteButton disabled={locked} take={paste} hint="In tiktok or instagram, tap share, then copy link. Use ones you have permission to use."/>
      {!!url && !pending && !busy && <View>
        <Text style={styles.kicker}>You stopped this one</Text>
        <Text own numberOfLines={1} style={[styles.body, { paddingVertical: 10 }]}>{url.replace(/^https?:\/\/(www\.)?/, '')}</Text>
        <View style={flowStyles.row}>
          <Button secondary compact label="Use it" disabled={locked} onPress={() => pick(url)}/>
          <Button quiet compact label="Remove" disabled={busy} onPress={() => void perform(async () => { await draftStore.clear(); if (isCurrent()) setUrl(''); })}/>
        </View>
      </View>}
      {shared.length > 0 && <View>
        <Text style={styles.kicker}>You shared these</Text>
        {shared.map(link => <View key={link.id} style={{ paddingVertical: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: color.edge }}>
          <Text own selectable numberOfLines={2} style={styles.body}>{link.url}</Text>
          {!link.owner && <Text style={styles.dim}>Shared while you were signed out. Make sure it’s meant for this account.</Text>}
          <View style={flowStyles.row}>
            <Button secondary compact label="Use this one" accessibilityLabel="Use shared link" disabled={locked} onPress={() => { const next = pastedVideo(link.url); if (next) pick(next, link.id); else setError('That link isn’t a tiktok or instagram video.'); }} />
            <Button quiet compact label="Remove" accessibilityLabel="Remove shared link" disabled={busy} onPress={() => void perform(async () => { await shareInbox.acknowledge(link.id, owner); setShared(await shareInbox.list(owner)); })} />
          </View>
        </View>)}
      </View>}
    </> : <>
      <View><Picked key={confirmed} url={confirmed}/></View>
      {pending ? <Text style={styles.dim}>We sent this one but didn’t hear back. Try again and we’ll pick up the same script.{later ? ' Your new video is next.' : ''}</Text> : !had && <>
        <View style={{ gap: 10 }}>
          <Text style={styles.kicker}>Who’s it for?</Text>
          <View style={flowStyles.row}>
            <Choice label="Just me" selected={brand === ''} disabled={locked} onPress={() => pickBrand('')} />
            {brands.map(b => <Choice key={b.id} own label={brandDisplay(b)} selected={brand === b.id} disabled={locked} onPress={() => pickBrand(b.id)} />)}
            <Button quiet compact label={brands.length ? 'Edit brands' : 'Add a brand'} disabled={busy} onPress={() => { setLeft(null); router.push('/brands'); }}/>
          </View>
        </View>
        <Agree label="Content rights and AI processing consent" value={consent} disabled={busy} onChange={tick}>{generationConsentText}</Agree>
      </>}
    </>}
  </Screen>;
}
