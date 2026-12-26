import {socialAvailability} from '../../shared/product';
import { analytics } from './analytics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, View } from 'react-native';
import { haptic } from './haptics';
import * as Clipboard from 'expo-clipboard';
import type { Project } from './studio/model';
import { studioService } from './studio/service';
import { Preview } from './studio/Preview';
import { destinations, exportEligibility, outcomeText, publishingGate, type Destination, type HandoffResult } from './publishing';
import { Choice, flowStyles } from './redesign/ui';
import { InBlocks } from './blocks/blocks';
import { Back, Button, Disclosure, ErrorText, Field, LoadingCard, Moment, Screen, styles, Text, useReducedMotion } from './ui';

export function PublishSheet({ project, exportID, owner, close }: {
  project: Project; exportID: string; owner: string; close: () => void;
}) {
  const api = useMemo(() => studioService(owner), [owner]);
  const reduced = useReducedMotion();
  // What they wrote for the last version still fits this one.
  const draft = project.publicationDrafts?.[exportID] ?? [...project.exports].reverse().flatMap(e => project.publicationDrafts?.[e.id] ?? [])[0];
  const [destination, setDestination] = useState<Destination>(draft?.destination??'instagram');
  const destinationInfo = destinations.find(d => d.id === destination)!;
  const shareLabel = destination === 'other' ? 'Share it' : `Post to ${destinationInfo.label}`;
  const [caption, setCaption] = useState(draft?.caption??'');
  const [uri, setURI] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [outcome, setOutcome] = useState<HandoffResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const live = useRef(true);
  const video = project.exports.find(e => e.id === exportID);
  useEffect(() => {
    live.current = true;
    void (async () => {
      const checked = exportEligibility(project, owner, exportID);
      const source = await api.uri(project.id, checked.file);
      if (live.current) setURI(source);
    })().catch(e => { if (live.current) setError(e.message); });
    return () => { live.current = false; };
  }, [api, project, owner, exportID]);
  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setOutcome(null);
    try { await action(); }
    catch (e) { if (live.current) setError(e instanceof Error ? e.message : 'That didn’t work. Your video is still here, so try again.'); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }
  async function handoff(method: 'system_share' | 'photos', action: () => Promise<HandoffResult>) {
    await savePublishingDraft().catch(() => {});
    try {
      const result = await action();
      analytics.capture(owner, { event: 'mobile_handoff_result', destination, method, outcome: result });
      return result;
    } catch (error) {
      analytics.capture(owner, { event: 'mobile_handoff_result', destination, method, outcome: 'failed' });
      throw error;
    }
  }
  async function savePublishingDraft(){
    const latest=await api.load(project.id);
    if(!latest.exports.some(e=>e.id===exportID&&e.status==='done'))throw Error('This finished video is missing.');
    await api.save({...latest,publicationDrafts:{...latest.publicationDrafts,[exportID]:{destination,caption}}});
  }
  function finish(){void perform(async()=>{await savePublishingDraft();close();});}
  // The line above the button says what happens; the system sheet itself can be cancelled.
  function share() {
    void perform(async () => {
      const result = await handoff('system_share', () => api.share(project.id, exportID));
      if (live.current) { setOutcome(result); if (result === 'saved') setSaved(true); if (result === 'saved' || result === 'shared') haptic('reward'); }
    });
  }
  const handedOff = outcome === 'saved' || outcome === 'shared';
  return <Modal presentationStyle="pageSheet" animationType={reduced ? 'none' : 'slide'} onRequestClose={() => { if (!busy) finish(); }}>
    <InBlocks tone="plum"><Screen title="Post it" header={<View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}>
      <Back label="Done" disabled={busy} onPress={finish} />
    </View>} scrollKey={outcome ?? ''} footer={<View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 8, gap: 8 }}>
      <Text style={[styles.dim, { textAlign: 'center' }]}>{destination === 'other' ? 'Pick an app next. You finish posting there.' : `You finish posting in ${destinationInfo.label}.`}</Text>
      <Button label={shareLabel} busy={busy} disabled={busy || !uri} onPress={share} />
      <Button quiet label={saved ? 'Saved to Photos' : 'Save to Photos'} disabled={busy || !uri || saved} onPress={() => void perform(async () => {
        const result = await handoff('photos', () => api.saveVideo(project.id, exportID));
        if (live.current) { setOutcome(result); setSaved(result === 'saved'); if (result === 'saved') haptic('success'); }
      })} />
    </View>}>
      <ErrorText message={error} />
      {!uri && !error && <LoadingCard label="Getting your video" />}
      {outcome && handedOff ? <Moment title="done. go post it." detail={outcomeText[outcome]}>
        {destinationInfo.openURL && <Button secondary label={`Open ${destinationInfo.label}`} disabled={busy} onPress={() => void perform(async () => {
          // A universal link opens the supported website/app. It never transfers the MP4 or posts it.
          await Linking.openURL(destinationInfo.openURL!);
        })} />}
      </Moment> : <>
        {uri && <View style={{alignSelf:'center',width:180,height:320,borderRadius:24,overflow:'hidden'}}><Preview uri={uri} height={320}/></View>}
        {outcome && <Text accessibilityLiveRegion="polite" style={styles.dim}>{outcomeText[outcome]}</Text>}
      </>}
      <View style={styles.spread}>
        <Text style={styles.kicker}>Where to?</Text>
        <View style={flowStyles.row}>
          {destinations.map(d => <Choice key={d.id} label={d.label} selected={destination === d.id} disabled={busy}
            onPress={() => { setDestination(d.id); setOutcome(null); }} />)}
        </View>
      </View>
      <View style={styles.spread}>
        <Text style={styles.kicker}>Caption</Text>
        <Field testID="post-caption" accessibilityLabel="Post caption" placeholder="say something about it" multiline maxLength={2200} value={caption}
          editable={!busy} onChangeText={value => { setCaption(value); setCopied(false); }} style={{ minHeight: 92, textAlignVertical: 'top' }} />
        <View style={styles.bar}>
          <Text style={[styles.dim, { flex: 1 }]}>Copy it, then paste it in the app.</Text>
          <Button secondary compact label={copied ? 'Copied' : 'Copy caption'} disabled={busy || !caption.trim()} onPress={() => void perform(async () => {
            if (!(await Clipboard.setStringAsync(caption))) throw new Error('Couldn’t copy your caption.');
            if (live.current) setCopied(true);
          })} />
        </View>
      </View>
      <Disclosure label="Why can’t lynxr post it for me?" detail="and what to do if the app isn’t in the list">
        <View style={styles.spread}>
          <Text style={styles.dim}>{publishingGate(destination).reason}</Text>
          {socialAvailability(destination).map(item => <Text key={item.label} style={styles.dim}>{item.label}: not available yet.</Text>)}
          <Text style={styles.dim}>You pick the account and who can see it in the app. Sharing sends the video only, not the caption.</Text>
          <Text style={styles.dim}>App not in the list? Save to Photos, open the app and pick the video there.</Text>
          <Text style={styles.mono}>{video?.duration?.toFixed(1)}s · {video?.width} × {video?.height}</Text>
        </View>
      </Disclosure>
    </Screen></InBlocks>
  </Modal>;
}
