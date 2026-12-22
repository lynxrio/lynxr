import {socialAvailability} from '../../shared/product';
import { analytics } from './analytics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { Project } from './studio/model';
import { studioService } from './studio/service';
import { Preview } from './studio/Preview';
import { destinations, exportEligibility, outcomeText, publishingGate, type Destination, type HandoffResult } from './publishing';
import { Button, color, Disclosure, ErrorText, Field, Icon, LoadingCard, Screen, styles, Text, useReducedMotion } from './ui';

export function PublishSheet({ project, exportID, owner, close }: {
  project: Project; exportID: string; owner: string; close: () => void;
}) {
  const api = useMemo(() => studioService(owner), [owner]);
  const reduced = useReducedMotion();
  const [destination, setDestination] = useState<Destination>(project.publicationDrafts?.[exportID]?.destination??'instagram');
  const destinationInfo = destinations.find(d => d.id === destination)!;
  const shareLabel = destination === 'other' ? 'Share video' : `Share to ${destinationInfo.label}`;
  const [caption, setCaption] = useState(project.publicationDrafts?.[exportID]?.caption??'');
  const [draftSaved,setDraftSaved]=useState(false);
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
    catch (e) { if (live.current) setError(e instanceof Error ? e.message : 'Couldn’t complete this action. Your video is retained.'); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }
  async function handoff(method: 'system_share' | 'photos', action: () => Promise<HandoffResult>) {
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
    if(!latest.exports.some(e=>e.id===exportID&&e.status==='done'))throw Error('The finished export is unavailable.');
    await api.save({...latest,publicationDrafts:{...latest.publicationDrafts,[exportID]:{destination,caption}}});
    if(live.current)setDraftSaved(true);
  }
  function finish(){void perform(async()=>{await savePublishingDraft();close();});}
  function share() {
    Alert.alert(`${shareLabel}?`,
      'iOS will open its share sheet. Choose the destination there. Only the finished video is sent; copy your caption separately. Finish and confirm posting in the receiving app.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Choose app', onPress: () => void perform(async () => {
          const result = await handoff('system_share', () => api.share(project.id, exportID));
          if (live.current) { setOutcome(result); if (result === 'saved') setSaved(true); }
        }) },
      ]);
  }
  return <Modal presentationStyle="pageSheet" animationType={reduced ? 'none' : 'slide'} onRequestClose={() => { if (!busy) finish(); }}>
    <Screen header={<View style={[styles.bar, { paddingHorizontal: 20, paddingVertical: 8 }]}>
      <Text accessibilityRole="header" style={styles.h2}>Save or share video</Text>
      <Button secondary compact label="Done" disabled={busy} onPress={finish} />
    </View>} footer={<View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}>
      <Button label={shareLabel} disabled={busy || !uri} onPress={share} />
      <Text style={[styles.dim, { fontSize: 12, textAlign: 'center' }]}>Choose the app in the iOS share sheet · original retained</Text>
    </View>}>
      {!uri&&!error&&<LoadingCard label="Preparing playable export…"/>}
      {busy&&<LoadingCard label="Completing your requested save or share…"/>}
      {uri && <Preview uri={uri} height={220} />}
      <Text style={styles.mono}>{video?.duration?.toFixed(1)}s · {video?.width} × {video?.height}</Text>
      <Text style={styles.kicker}>Destination</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {destinations.map(d => <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={d.label}
          accessibilityState={{ selected: destination === d.id, disabled: busy }} disabled={busy}
          onPress={() => { setDestination(d.id); setOutcome(null);setDraftSaved(false); }}
          style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: destination === d.id ? color.fill : color.panel }}>
          <Text style={{ color: destination === d.id ? color.onFill : color.ink }}>{d.label}</Text>
        </Pressable>)}
      </View>
      <Text style={styles.kicker}>Caption</Text>
      <Field testID="post-caption" accessibilityLabel="Post caption" placeholder="Write a caption…" multiline maxLength={2200} value={caption}
        editable={!busy} onChangeText={value => { setCaption(value); setCopied(false);setDraftSaved(false); }} />
      <Button secondary label={draftSaved?"Publishing draft saved on this iPhone":"Save publishing draft"} disabled={busy} onPress={()=>void perform(savePublishingDraft)}/>
      <Button secondary compact label={copied ? 'Caption copied' : 'Copy caption'} disabled={busy || !caption.trim()} onPress={() => void perform(async () => {
        if (!(await Clipboard.setStringAsync(caption))) throw new Error('Couldn’t copy your caption.');
        if (live.current) setCopied(true);
      })} />
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="person.crop.circle" fallback="○" /><Text style={styles.body}>Account chosen in the destination app</Text></View>
        <Text style={styles.dim}>{publishingGate(destination).reason}</Text>
        {destination === 'tiktok' && <Text style={styles.dim}>Finish editing and choose privacy in TikTok. Sharing does not confirm a public post or an API draft upload.</Text>}
        {destination === 'instagram' && <Text style={styles.dim}>Choose Reel inside Instagram. Lynxr does not send to Stories or confirm publication.</Text>}
      </View>
      <Disclosure label="Direct publishing unavailable" detail="Use iOS sharing or save your video instead">
      {socialAvailability(destination).map(item=><Button key={item.label} secondary disabled label={item.label+' · unavailable'} onPress={()=>{}}/>)}
      </Disclosure>
      <ErrorText message={error} />
      {outcome && <Text accessibilityLiveRegion="polite" style={styles.body}>{outcomeText[outcome]}</Text>}
      <Button secondary label={saved ? 'Saved to Photos' : 'Save video to Photos'} disabled={busy || !uri || saved} onPress={() => void perform(async () => {
        const result = await handoff('photos', () => api.saveVideo(project.id, exportID));
        if (live.current) { setOutcome(result); setSaved(result === 'saved'); }
      })} />
      {destinationInfo.openURL && <Button secondary compact label={`Open ${destinationInfo.label}`} disabled={busy} onPress={() => void perform(async () => {
        // A universal link opens the supported website/app. It never transfers the MP4 or posts it.
        await Linking.openURL(destinationInfo.openURL!);
      })} />}
      <Text style={styles.dim}>Open uses the app or its website; it does not transfer the video. If the app is missing from sharing, save the video, open the app and select the saved MP4. Save to Files is also available in iOS sharing. The receiving app controls supported formats and account eligibility.</Text>
    </Screen>
  </Modal>;
}
