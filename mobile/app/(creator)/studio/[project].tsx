import {openPage} from '../../../src/redesign/pages';
import { haptic } from '../../../src/haptics';
import {PerformanceReview} from '../../../src/studio/PerformanceReview';
import {reportPublication} from '../../../src/studio/intelligence';
import * as WebBrowser from 'expo-web-browser';
import {AIReview} from '../../../src/studio/AIReview';
import {buildEditPlan,decideEdit} from '../../../src/studio/recommendations';
import {SpeechEditor} from '../../../src/studio/SpeechEditor';
import {templateContext} from '../../../../shared/campaign';
import { analytics } from '../../../src/analytics';
import { Text, Field as TextInput } from '../../../src/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFromFolder } from '../../../src/redesign/from-folder';
import { PublishSheet } from '../../../src/PublishSheet';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {importPickedVideo} from '../../../src/studio/import';
import { useSession } from '../../../src/auth';
import { addRecordingSlot, editShot, move, selected } from '../../../src/studio/model';
import { applyShotDraft, clipTimeline, editorJournal, nudgeTrim, shotDraft } from '../../../src/studio/editing';
import type { EditorDraft, ShotDraft } from '../../../src/studio/editing';
import { randomUUID } from 'expo-crypto';
import * as Clipboard from 'expo-clipboard';
import type { Project, Shot } from '../../../src/studio/model';
import { studioService } from '../../../src/studio/service';
import {AudioEditor} from '../../../src/studio/AudioEditor';
import { Recorder } from '../../../src/studio/Recorder';
import { LocalPreview, Preview } from '../../../src/studio/Preview';
import { scriptDisplay } from '../../../src/script-display';
import { FinishedVideo, LineList, missingTitle, shotText, Working } from '../../../src/studio/RollResult';
import { covered, cutOff, filmed, isWhole, keepWhole, pendingRoll, pickAttempt, rollLines, reword, startRoll, turnedDown } from '../../../src/studio/roll';
import { blank } from '../../../src/redesign/waiting';
import { PlusTile } from '../../../src/redesign/EmptyTab';
import { InBlocks, Sign, Slab } from '../../../src/blocks/blocks';
import { inBlocks } from '../../../src/blocks/on';
import { unfilmed } from '../../../src/studio/own-script';
import { Clock, useFront } from '../../../src/redesign/front';
import { onLeave, useFilming, useNoBar } from '../../../src/redesign/stay';
import { desktop } from '../../../src/theme';
import { engine } from '../../../src/editor/Stage';
import { VideoEditor } from '../../../src/editor/VideoEditor';
import { openEdit, plan } from '../../../src/studio/timeline';
import { Win } from '../../../src/blocks/Win';
import { Back, Button, color, Disclosure, ErrorText, LoadingCard, Moment, ToggleRow, Screen, styles } from '../../../src/ui';

/** A changed edit means the last finished video no longer matches; rendering sets this back to 'export'. */
const changed = (p: Project): Project => ({ ...p, workflow: { version: 1, stage: 'edit', updatedAt: new Date().toISOString() } });

export default function StudioPage() {
  const { project, read, film, edit, from } = useLocalSearchParams<{ project: string; read?: string; film?: string; edit?: string; from?: string }>();
  return <Studio id={project} read={read} film={film} edit={edit} from={from}/>;
}
/** `away`: opened by the editor page itself, so back leaves it. */
export function Studio({ id, read, film, edit, from, away, rested }: { /** Where back leads, when it isn’t the library. */ from?: string; /** They swiped away and what they changed is saved. */ rested?: () => void; id: string; read?: string; /** Straight to the camera with these words, and back to where they were if they change their mind. */ film?: string; edit?: string; away?: () => void; }) {
  const owner = useSession()!.user.id;
  const {height: screenHeight} = useWindowDimensions();
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [p, setProject] = useState<Project | null>(null);
  const [index, setIndex] = useState(0);
  const restoredStage=useRef<string|null>(null);
  const [mode, setMode] = useState<'shots' | 'edit' | 'export'>('shots');
  useEffect(()=>{if(p&&p.ownerId===owner&&p.id===id&&restoredStage.current!==owner+id){restoredStage.current=owner+id;if(p.workflow&&edit!=='1')setMode(p.workflow.stage==='film'?'shots':p.workflow.stage);}},[p,owner,id,edit]);
  const hasProject = p !== null;
  useEffect(() => {
    if (hasProject) analytics.capture(owner, { event: 'mobile_studio_stage_viewed', stage: mode });
  }, [owner, mode, hasProject]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [won,setWon]=useState(false);
  const cancelledAnalysis=useRef(false);
  const [analyzing,setAnalyzing]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [includeExportText,setIncludeExportText]=useState(false);
  const rolled=!!p?.roll;
  // Captions come with a filmed script; hand-built projects stay clean until asked.
  useEffect(()=>setIncludeExportText(rolled),[owner,id,rolled]);
  const lock = useRef(false);
  const activeOperation=useRef<symbol|null>(null);
  const alive = useRef(true);
  const [camera, setCamera] = useState<'shot' | 'roll' | null>(null);
  // The film-and-watch flow is the default; the clip editor sits behind "edit".
  const [view, setView] = useState<'flow' | 'editor'>('flow');
  const [editing, setEditing] = useState(false);
  const [sorting, setSorting] = useState(false);
  // Between stopping the camera and what comes next.
  const [landing, setLanding] = useState(false);
  const [sortFailed, setSortFailed] = useState(false);
  const [renderPaused, setRenderPaused] = useState(false);
  const [openLine, setOpenLine] = useState<string | null>(null);
  const cancelledRender = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fromFolder = useFromFolder(), toLibrary = () => from === 'home' ? openPage(router,'home') : fromFolder() ? router.back() : openPage(router,'library',(p&&unfilmed(p)?'scripts':'projects')+(p?'#'+p.id:''));
  const [playbackRequest, setPlaybackRequest] = useState(0);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const [portraitPreview,setPortraitPreview]=useState(false);
  const draftRef=useRef<EditorDraft|null>(null);
  const [draftStatus,setDraftStatus]=useState<'idle'|'saving'|'saved'|'failed'>('idle');
  const [draftIssue,setDraftIssue]=useState<string|null>(null);
  const [recoveredDraft,setRecoveredDraft]=useState(false);
  const [retainedDrafts,setRetainedDrafts]=useState<EditorDraft[]>([]);
  const context=useRef({owner,id});context.current={owner,id};
  const current=()=>alive.current&&context.current.owner===owner&&context.current.id===id;
  const journal=useMemo(()=>editorJournal(d=>api.saveEditorDraft(id,d),(token,revision)=>api.acknowledgeEditorDraft(id,token,revision)),[api,id]);
  const [draft, setDraft] = useState<ShotDraft>({
    spoken: '',
    visual: '',
    onScreen: '',
    target: '',
    caption: '',
    captionEnabled: false,
    overlayText:'',
    start: '0',
    end: '',
  });
  const campaign=useMemo(()=>templateContext(p?.script.snapshot),[p?.script.snapshot]);
  const timeline=useMemo(()=>p?clipTimeline(p):null,[p]);
  const shot = p?.shots[index];
  const take = p && shot ? selected(p, shot) : undefined;
  const latestExport=p?.exports.filter(e=>e.status==='done').at(-1);
  const previewExport=p?.exports.find(e=>preview?.endsWith('/'+e.file));
  // Attempts share one file, so the take's id travels behind the address.
  const previewTake=p?.takes.find(t=>preview?.endsWith('#'+t.id));
  const pending = useMemo(() => p ? pendingRoll(p) : null, [p]);
  const lines = useMemo(() => p ? rollLines(p) : [], [p]);
  const missing = p?.shots.filter(s => !covered(p, s)) ?? [];
  const nothingFilmed = !!p && !p.takes.some(t => t.state === 'ready');
  const lastRender = p?.exports.at(-1);
  const upToDate = lastRender?.status === 'done' && p?.workflow?.stage === 'export';
  const previewSelected=!!previewTake&&previewTake.id===shot?.selectedTakeId;
  const wantsEdit = useRef(edit === '1');
  const [opening, setOpening] = useState(film === '1'), came = useRef(film === '1'), started = useRef(false);
  const load = useCallback(async () => {
    const flushed=await journal.flush().then(()=>true,()=>false);
    const [project,saved]=await Promise.allSettled([api.load(id),api.readEditorDraft(id)]);
    if(!alive.current||context.current.owner!==owner||context.current.id!==id)return;
    if(project.status==='rejected')throw project.reason;
    // A recording an earlier version turned down is still a recording.
    const got=project.value,unsorted=away?pendingRoll(got):null,whole=unsorted||turnedDown(got)?keepWhole(got,unsorted??undefined):got,kept=cutOff(whole),data=kept===got?got:await api.save(kept);
    if(!current())return;
    if(saved.status==='rejected') {
      setMode('edit');setView('editor');
      setDraftIssue(saved.reason instanceof Error?saved.reason.message:'Couldn’t open your last edits. Your video is safe.');
    } else {
      const pending=draftRef.current?.state==='pending'?draftRef.current:saved.value?.state==='pending'?saved.value:null;
      if(pending) {
        draftRef.current=pending;
        setRecoveredDraft(true);
        const at=data.shots.findIndex(s=>s.id===pending.shotId);
        if(pending.ownerId!==owner||pending.projectId!==id||at<0||pending.baseRevision!==data.revision) {
          setMode('edit');setView('editor');
          setDraftIssue('This video changed after you made these edits. Both are safe. Copy your changes before you carry on.');
        } else {
          setIndex(at);
          // Script wording typed before filming reopens in place; clip edits reopen in the editor.
          if(data.takes.some(t=>t.state==='ready')){setMode('edit');setView('editor');}else setEditing(true);
          setDraft(pending.fields);setDraftStatus(flushed?'saved':'failed');setDraftIssue(null);
        }
      } else {
        setDraftIssue(null);
        // Picked in the editor: straight to the edits, once. Going back from there is the video itself.
        if(wantsEdit.current&&!pendingRoll(data)&&(away||data.takes.some(t=>t.state==='ready'))){wantsEdit.current=false;setMode('edit');setView('editor');}
        // Filmed and not finished: the next thing is editing it, so that is what opens.
        else if(!away&&!came.current&&engine()&&!pendingRoll(data)&&data.takes.some(t=>t.state==='ready')&&(!!data.edit||data.shots.every(s=>covered(data,s)))&&!data.exports.some(e=>e.status==='done')){setMode('edit');setView('editor');}
      }
    }
    setProject(data);
    try {const retained=await api.retainedEditorDrafts(id);if(current())setRetainedDrafts(retained);}
    catch {if(current())setError('Couldn’t find your set-aside edits. They’re still on this iPhone.');}
  }, [api,id,journal,owner]);
  useEffect(() => {
    alive.current = true;
    activeOperation.current=null;lock.current=false;setBusy(false);setError(null);setPreview(null);setCamera(null);setPublishing(null);
    draftRef.current=null;setProject(null);setIndex(0);setDraftIssue(null);setDraftStatus('idle');setRecoveredDraft(false);setRetainedDrafts([]);
    setView(away?'editor':'flow');setEditing(false);setSorting(false);setLanding(false);setSortFailed(false);setRenderPaused(false);setOpenLine(null);
    void load().catch((e) => {if(current())setError(e.message);});
    const sub = AppState.addEventListener('change', (s) => {
      // iPhone's own questions and Control Center only cover the app for a moment, so what is being made carries on.
      if (s !== 'active') {void journal.flush().catch(()=>{});if(s==='background')void api.cancel();}
      else {setSortFailed(false);if(!cancelledRender.current)setRenderPaused(false);if(!lock.current)void load().catch((e) => {if(current())setError(e.message);});}
    });
    return () => {alive.current=false;sub.remove();void api.cancel();};
  }, [api,load,journal]);
  useEffect(() => {
    if (!shot||!p||draftRef.current?.state==='pending'&&draftRef.current.shotId===shot.id)return;
    setDraft(shotDraft(p,shot));
  }, [shot,take,p]);
  function updateDraft(patch:Partial<ShotDraft>) {
    if(!p||!shot||busy||draftIssue)return;
    const fields={...(draftRef.current?.state==='pending'&&draftRef.current.shotId===shot.id?draftRef.current.fields:draft),...patch};
    const snapshot:EditorDraft={version:1,id:randomUUID(),ownerId:owner,projectId:id,shotId:shot.id,
      baseRevision:draftRef.current?.state==='pending'?draftRef.current.baseRevision:p.revision,state:'pending',fields};
    draftRef.current=snapshot;setDraft(fields);setDraftStatus('saving');
    void journal.persist(snapshot).then(()=>{if(current()&&draftRef.current?.id===snapshot.id)setDraftStatus('saved');})
      .catch(()=>{if(current()&&draftRef.current?.id===snapshot.id){setDraftStatus('failed');setError('Your last change didn’t save. Keep this open and copy your changes. Your video is safe.');}});
  }
  async function perform(run: () => Promise<void>, propagate = false) {
    if (lock.current) return;
    const operation=Symbol();activeOperation.current=operation;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      if (current())
        setError(
          e instanceof Error
            ? e.message
            : 'That didn’t work. Your video is safe. Try again.',
        );
      if(propagate)throw e;
    } finally {
      if(activeOperation.current===operation){
        activeOperation.current=null;lock.current=false;
        if(current())setBusy(false);
      }
    }
  }
  async function save(next: Project) {
    // Viewing a project must not churn its revision or overwrite a recording manifest.
    if (p && JSON.stringify(next) === JSON.stringify(p)) return p;
    if (p && next.workflow?.stage === 'export' && JSON.stringify([next.shots, next.audioMix, next.edit]) !== JSON.stringify([p.shots, p.audioMix, p.edit])) next = changed(next);
    const saved = await api.save(next);
    if (current()) setProject(saved);
    return saved;
  }
  async function saveDraft() {
    if (!p || !shot) throw new Error('This video isn’t open yet.');
    if(draftIssue)throw new Error(draftIssue);
    const pending=draftRef.current;
    if(pending && (pending.baseRevision!==p.revision||pending.shotId!==shot.id)){setDraftIssue('This video changed after you made these edits. Both are safe.');throw Error('This video changed after you made these edits. Both are safe.');}
    const next=applyShotDraft(p,shot,draft);
    await journal.flush();
    const saved=await save(next);
    if(pending) {
      try {
        if(!await journal.acknowledge(pending.id,saved.revision)||draftRef.current?.id!==pending.id)
          throw Error('You have newer changes. Both versions are safe.');
      } catch(e) {
        if(current())setDraftIssue(e instanceof Error?e.message:'Couldn’t finish saving. Your video and changes are safe.');
        throw e;
      }
      draftRef.current=null;
      if(current()){setDraftStatus('idle');setRecoveredDraft(false);setDraft(shotDraft(saved,saved.shots.find(s=>s.id===shot.id)!));}
    }
    return saved;
  }
  async function analyzeFootage(){
    cancelledAnalysis.current=false;setAnalyzing(true);
    try{
    const started=performance.now();let next=await saveDraft();const notices:string[]=[];
    for(const t of next.takes.filter(t=>t.state==='ready')){
      if(!current())throw Error('You’re signed in to another account.');
      if(cancelledAnalysis.current)throw Error('Stopped. Everything found so far is kept.');
      if(!t.analysis){try{next=await api.analyzeTake(id,t.id);if(current())setProject(next);}catch(e){notices.push(e instanceof Error?e.message:'One take couldn’t be checked.');}}
      if(!cancelledAnalysis.current&&next.shots.some(s=>s.selectedTakeId===t.id)&&!t.speech&&t.hasAudio&&(t.duration??Infinity)<=60.1){
        try{next=await api.transcribe(id,t.shotId,t.id);if(current())setProject(next);}catch(e){notices.push(e instanceof Error?e.message:'We couldn’t hear the words in one take.');}
      }
    }
    if(cancelledAnalysis.current)throw Error('Stopped. Everything found so far is kept.');
    const plan=buildEditPlan(next,randomUUID,new Date().toISOString(),(performance.now()-started)/1000);
    plan.limitations.push(...[...new Set(notices)]);
    await save({...next,editPlan:plan,editPlanHistory:[...(next.editPlanHistory??[]),...(next.editPlan?[next.editPlan]:[])]});
    }finally{if(current())setAnalyzing(false);}
  }
  async function reviewDecision(suggestion:string,decision:'accepted'|'rejected'|'undone'){
    const saved=await saveDraft();const next=await save(decideEdit(saved,suggestion,decision,new Date().toISOString()));
    const currentShot=next.shots.find(s=>s.id===shot?.id);if(current()&&currentShot)setDraft(shotDraft(next,currentShot));
    setPreview(null);
  }
  async function renderEditPreview(){
    await saveDraft();setExporting(true);setMode('export');setPreview(null);
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    try{const result=await make(true);if(current()){setProject(result);setIncludeExportText(true);const last=result.exports.at(-1)!;setPreview(await api.uri(id,last.file));setMode('export');}}
    finally{if(current())setExporting(false);}
  }
  async function retainDraft() {
    const pending=draftRef.current;
    if(!p||!shot||!pending)return;
    await journal.flush();
    if(!await api.retainEditorDraft(id,pending.id))throw Error('Your changes moved on. Open this video again.');
    if(!current())return;
    draftRef.current=null;setDraftIssue(null);setDraftStatus('idle');setRecoveredDraft(false);
    setDraft(shotDraft(p,shot));
    const retained=await api.retainedEditorDrafts(id);if(current())setRetainedDrafts(retained);
  }
  function quickTrim(boundary:'start'|'end',delta:number) {
    try {if(take?.duration)updateDraft(nudgeTrim(draft,take.duration,boundary,delta));}
    catch(e) {setError(e instanceof Error?e.message:'Check the start and end times.');}
  }
  async function navigate(delta: number) {
    await saveDraft();
    setPreview(null);
    setIndex(index + delta);
  }
  async function openCamera() {
    await saveDraft();
    // Ask before the viewfinder mounts so the permission sheet cannot interrupt a take. After a no, the camera page says what to do.
    await api.permissions().catch(() => false);
    await api.speech().catch(() => undefined);
    setPreview(null);
    setCamera('shot');
  }
  async function openRoll(onlyShotId?: string) {
    const saved = await saveDraft();
    await api.permissions().catch(() => false);
    await api.speech().catch(() => undefined);
    await save(startRoll(saved, randomUUID, new Date().toISOString(), onlyShotId));
    if (!current()) return;
    setIndex(0); setView('flow'); setEditing(false); setOpenLine(null); setSortFailed(false); setRenderPaused(false); setPreview(null); setCamera('roll');
  }
  function filmMissing(target: Shot) {
    if (!p) return;
    if (target.spoken?.trim()) { void perform(() => openRoll(target.id)); return; }
    setIndex(p.shots.findIndex(s => s.id === target.id));
    void perform(openCamera);
  }
  /** Done filming: straight into the editor, with the first cut being made for them. */
  const justFilmed = useRef(false);
  const toEditor = () => { if (!engine()) return; justFilmed.current = true; setPreview(null); setEditing(false); setMode('edit'); setView('editor'); };
  async function sort() {
    if (!p || !pending) return;
    setSorting(true); setSortFailed(false);
    try {
      let heard = p, take = pending;
      if (!take.rollWords) {
        heard = await api.transcribeRoll(id, take.id);
        take = heard.takes.find(t => t.id === pending.id) ?? take;
      }
      // Leaving mid-way keeps the recording unsorted, so reopening picks up here.
      if (!current()) return;
      const saved = await api.save(changed(filmed(heard, take, take.rollWords?.words ?? [], randomUUID)));
      if (current()) { setProject(saved); haptic('success'); toEditor(); }
    } catch (e) {
      // It couldn't be listened to, but it was filmed. All of it opens in the editor, which can try listening again.
      if (current() && AppState.currentState === 'active') try {
        const latest = await api.load(id), raw = pendingRoll(latest);
        if (raw) { const saved = await api.save(changed(keepWhole(latest, raw))); if (current()) { setProject(saved); toEditor(); } return; }
      } catch { /* The page below says it is safe and offers another go. */ }
      if (current()) { setSortFailed(true); const latest = await api.load(id).catch(() => null); if (latest && current()) setProject(latest); }
      throw e;
    } finally { if (current()) setSorting(false); }
  }
  /** What they cut in the editor is what gets made. Until they have cut anything, the lines go in as filmed, with the natural filter if it was on. */
  const make = (text: boolean) => p && (p.edit || p.takes.some(t => t.retouch)) && engine() ? api.exportTimeline(id, plan(p, openEdit(p, randomUUID), text)) : api.export(id, text);
  async function render() {
    cancelledRender.current = false; setRenderPaused(false); setExporting(true);
    try {
      const result = await make(true);
      if (current()) { setProject(result); haptic('reward'); if (!p?.exports.some(e => e.status === 'done')) setWon(true); }
      analytics.capture(owner, { event: 'mobile_export_completed' });
    } catch (e) {
      if (!current()) return;
      setRenderPaused(true);
      const latest = await api.load(id).catch(() => null);
      if (latest && current()) setProject(latest);
      if (!cancelledRender.current) throw e;
    } finally { if (current()) setExporting(false); }
  }
  const cancelRender = () => { cancelledRender.current = true; void api.cancel(); };
  const pick = (shotId: string, takeId: string) => void perform(async () => {
    if (!p) return;
    haptic('tick');
    const take = p.takes.find(t => t.id === takeId);
    await save(changed(take?.attempt ? pickAttempt(p, shotId, takeId) : editShot(p, shotId, { selectedTakeId: takeId, trimStart: 0, trimEnd: take?.duration ?? null })));
    if (current()) { setRenderPaused(false); setOpenLine(null); }
  });
  useEffect(() => {
    if (pending && view === 'flow' && !camera && !busy && !sortFailed) void perform(sort);
  }, [pending, view, camera, busy, sortFailed]);
  // One render per set of changes: it waits until no line is open, so several swaps share it.
  const shouldRender = !!p?.roll && view === 'flow' && !opening && !camera && !busy && !pending && !publishing && !draftIssue && !renderPaused
    && openLine === null && (missing.length === 0 || !!p.edit && !!latestExport) && !upToDate;
  useEffect(() => {
    if (!shouldRender) return;
    const timer = setTimeout(() => void perform(render), latestExport ? 1500 : 0);
    return () => clearTimeout(timer);
  }, [shouldRender, p?.revision]);
  async function afterCapture() {
    await load();
    let latest = await api.load(id);
    if (latest.workflow?.stage === 'export') latest = await api.save(changed(latest));
    if (!current()) return;
    setProject(latest);
    // With a script it is matched to the lines first, and goes on from there.
    if (view === 'flow' && !pendingRoll(latest) && latest.takes.some(t => t.state === 'ready')) toEditor();
  }
  // Came here to read: the teleprompter opens by itself, once. Closing it leaves them on the script.
  const wantsRead = useRef(read === '1');
  useEffect(() => {
    // Opening saves whatever is in the box, so it waits until the box holds this script's own words.
    if (!wantsRead.current || !p || !shot || busy || camera || draft.spoken !== shotDraft(p, shot).spoken) return;
    wantsRead.current = false;
    if (Platform.OS === 'ios' && !draftIssue && !recoveredDraft && !pending && nothingFilmed && lines.length) void perform(() => openRoll());
  }, [p, shot, draft, busy, camera, draftIssue, recoveredDraft, pending, nothingFilmed, lines]);
  // Pressed "film it": the camera is the next thing they see, never this page first.
  const shoot = async () => {
    const target = nothingFilmed ? undefined : missing.find(s => s.spoken?.trim()) ?? missing[0];
    if (target) { if (target.spoken?.trim()) await openRoll(target.id); else { setIndex(p!.shots.findIndex(s => s.id === target.id)); await openCamera(); } return; }
    // What is in the box may not be in the script yet; opening the camera saves it.
    if (p!.shots.some((s, i) => (i === index ? draft.spoken : s.spoken)?.trim())) await openRoll(); else { setEditing(false); await openCamera(); }
  };
  useEffect(() => {
    if (!opening || started.current) return;
    if (error || draftIssue || pending || Platform.OS !== 'ios') { came.current = false; setOpening(false); return; }
    if (!p || !shot || busy || !recoveredDraft && draft.spoken !== shotDraft(p, shot).spoken) return;
    started.current = true;
    void perform(shoot).finally(() => { if (alive.current) setOpening(false); });
  }, [opening, p, shot, draft, busy, error, draftIssue, recoveredDraft, pending]);
  useFilming(!away && (!!camera || opening || !!p && nothingFilmed && view === 'flow'), () => { if (!camera && !opening && !busy && !draftIssue && Platform.OS === 'ios') void perform(shoot); });
  // The bar is under this page too. Going somewhere from it saves what they changed, like the way back does, and it waits out a render.
  useNoBar(exporting || analyzing || sorting);
  const go = useRef<(to: () => void) => void>(() => {});
  const leaving = useRef<(() => Promise<void>) | null>(null);
  go.current = to => {
    if (leaving.current) { void leaving.current().then(to, () => setError('Your last change didn’t save. Your video is safe.')); return; }
    if (sorting) { to(); return; }
    void perform(async () => { if (p && shot && (!draftIssue || draftStatus === 'failed')) await saveDraft(); to(); });
  };
  useEffect(() => away ? undefined : onLeave(to => go.current(to)), []);
  // On the editor page, swiping off it is leaving it.
  const front = useFront(), was = useRef(front);
  useEffect(() => { const left = was.current && !front; was.current = front; if (left && away && p) go.current(() => rested?.()); }, [front]);
  if (camera && p && shot) {
    const rolling = camera === 'roll' ? p.roll?.shotIds.flatMap(shotId => p.shots.filter(s => s.id === shotId)) : undefined;
    return (<>
      <Clock light still/>
      <Recorder
        owner={owner}
        project={id}
        shot={rolling?.[0] ?? shot}
        roll={rolling?.length ? rolling.map(s => ({ id: s.id, text: s.spoken ?? '' })) : undefined}
        edit={async text => { await save(rolling?.length ? reword(p, text, randomUUID) : editShot(p, shot.id, { spoken: text.trim() })); }}
        position={index + 1}
        total={p.shots.length}
        close={() => {
          setCamera(null);
          if (came.current) { if (router.canGoBack()) router.back(); else openPage(router, 'library', 'scripts#' + id); return; }
          void perform(load);
        }}
        saved={() => {
          came.current = false; setPreview(null);
          if (camera === 'roll' || view === 'flow') { setCamera(null); setLanding(true); }
          void perform(afterCapture).finally(() => { if (alive.current) setLanding(false); });
        }}
        previous={index > 0 ? () => setIndex(index - 1) : undefined}
        next={
          index < p.shots.length - 1 ? () => setIndex(index + 1) : undefined
        }
      />
    </>);
  }
  if (opening) return <View style={{ flex: 1, backgroundColor: desktop.camera }}><Clock light still/></View>;
  if (view === 'flow') return flow();
  // Edits left half done in the old editor still open there, so nothing typed is lost.
  if (p && engine() && !draftIssue && !recoveredDraft) return <VideoEditor key={owner + id} owner={owner} first={p} auto={justFilmed.current || !p.edit && !latestExport && p.takes.some(t => t.kind === 'camera' && t.state === 'ready')} leaving={leaving} changed={setProject}
    away={away ?? (() => { if (edit === '1') { if (router.canGoBack()) router.back(); else openPage(router, 'library', 'projects#' + id); } else if (missing.length && !p.edit || latestExport) { justFilmed.current = false; setView('flow'); void perform(load); } else toLibrary(); })}/>;
  function flow() {
    const title = p ? scriptDisplay(p.script.snapshot, p.script.title) : null;
    const leave = () => {
      const out = away ?? toLibrary;
      if (sorting) { out(); return; }
      void perform(async () => { if (p && shot && editing) await saveDraft(); out(); });
    };
    const edits = (label = 'Edit') => <Button quiet label={label} disabled={busy} onPress={() => void perform(async () => { await saveDraft(); setEditing(false); setMode(p?.takes.length ? 'edit' : 'shots'); setView('editor'); })}/>;
    // Nothing filmed yet: this is still the recording part.
    const shooting = !!p && nothingFilmed;
    const frame = (body: ReactNode, footer?: ReactNode, key = '') => <InBlocks tone={shooting ? 'ice' : 'gold'}><Screen keeps title={shooting ? 'Record' : 'Editor'} header={<View style={{ paddingHorizontal: 22, minHeight: 52, justifyContent: 'center' }}><Back label="Back to projects" disabled={busy && !sorting} onPress={leave}/></View>} scrollKey={key} footer={footer ? <View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 6, gap: 4 }}>{footer}</View> : undefined}>
      <Clock light={inBlocks}/>
      {publishing && p && <PublishSheet key={`${owner}:${publishing}`} project={p} exportID={publishing} owner={owner} close={() => void perform(async()=>{const latest=await api.load(id);if(current()){setProject(latest);setPublishing(null);}})} />}
      {won && <Win title="Video made!" detail="It’s ready to post" closed={() => setWon(false)}/>}
      {body}
    </Screen></InBlocks>;
    const samples = p?.takes.some(t => t.kind === 'synthetic_fixture') && <Text accessibilityRole="alert" style={styles.error}>Sample clip, not filmed with your camera</Text>;
    if (!p) return frame(<><ErrorText message={error}/>{error ? <Button secondary label="Try again" disabled={busy} onPress={() => void perform(load)}/> : <LoadingCard label="Opening your video"/>}</>);
    if (pending || sorting || landing) return frame(sortFailed && !sorting && !landing
      ? <Moment mood="tired" title="We couldn’t edit it yet" detail="Your recording is safe on this iPhone."><ErrorText message={error}/></Moment>
      : <Working title="Editing your video" detail="Keep lynxr open. Your recording is already saved."/>,
      sortFailed && !sorting && !landing ? <><Button label="Try again" disabled={busy} onPress={() => void perform(sort)}/><Button quiet label="Film it again" disabled={busy || Platform.OS !== 'ios'} onPress={() => void perform(() => openRoll(p.roll?.shotIds.length === 1 ? p.roll.shotIds[0] : undefined))}/></> : undefined, 'sorting');
    const spoken = p.shots.filter(s => s.spoken?.trim());
    if (nothingFilmed) {
      return frame(<>
        <View style={{ gap: 6 }}>
          <Text own accessibilityRole="header" style={styles.h1}>{title!.title}</Text>
          <Text style={styles.dim}>{spoken.length ? 'Say it all in one go. If you mess up, just say the line again.' : 'Just film, or write what you want to say first.'}</Text>
        </View>
        <ErrorText message={error ?? (p.takes.some(t => t.state === 'damaged' || t.state === 'missing') ? 'That recording didn’t save. Film it again.' : null)}/>{samples}
        {title!.example && <View style={[styles.pill, { borderRadius: 0 }]}><Text style={styles.pillText}>Example script, not written by AI</Text></View>}
        <View style={{ gap: 18 }}>{p.shots.map((s, i) => editing && i === index || p.shots.length === 1 && !s.spoken?.trim()
          ? <View key={s.id} style={{ gap: 6 }}><TextInput autoFocus={editing} multiline editable={!busy && !draftIssue} accessibilityLabel={`Words for line ${i + 1}`} style={{ fontSize: 20, lineHeight: 28 }} value={i === index ? draft.spoken : s.spoken ?? ''} placeholder="What do you want to say?" onChangeText={v => updateDraft({ spoken: v })}/>
            {draftStatus === 'failed' && <Text style={styles.error}>That change didn’t save. Copy it before you leave.</Text>}</View>
          : <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Line ${i + 1}: ${shotText(s) || 'no words'}`} accessibilityHint="Changes the words" disabled={busy || !!draftIssue}
            onPress={() => void perform(async () => { await saveDraft(); setIndex(i); setEditing(true); })} style={({ pressed }) => ({ gap: 4, opacity: pressed ? 0.55 : 1 })}>
            {s.spoken?.trim() ? <Text own style={{ fontSize: 20, lineHeight: 28, color: color.ink }}>{s.spoken}</Text> : <Text style={{ fontSize: 20, lineHeight: 28, color: color.dim }}>No words</Text>}
            {!!s.visual && <Text own numberOfLines={2} style={styles.dim}>{s.visual}</Text>}
          </Pressable>)}</View>
        {spoken.length > 0 && !editing && <Text style={styles.dim}>Tap a line to change it.</Text>}
        {campaign && <Disclosure label="Brand brief" detail="What they asked for"><View style={styles.spread}>{campaign.rows.map(field => <Text own key={field.key} selectable style={styles.dim}>{field.label}: {field.value}</Text>)}</View></Disclosure>}
        {Platform.OS !== 'ios' && <Text style={styles.dim}>Filming only works on an iPhone for now.</Text>}
      </>, <><Button label="Film it" testID="record-shot" busy={busy} disabled={busy || !!draftIssue || Platform.OS !== 'ios'} onPress={() => void perform(shoot)}/>{edits('Other ways to film')}</>, 'script');
    }
    if (missing.length && !latestExport) {
      const needed = missing.flatMap(s => { const line = lines.find(l => l.shot.id === s.id); return line ? [line.number] : []; });
      const target = missing.find(s => lines.some(l => l.shot.id === s.id)) ?? missing[0]!;
      const number = lines.find(l => l.shot.id === target.id)?.number;
      return frame(<>
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={styles.h1}>{needed.length ? missingTitle(needed) : missing.length === 1 ? 'One more shot to film' : `${missing.length} more shots to film`}</Text>
          <Text style={styles.dim}>{!needed.length ? 'There are no words in it. Just show it.' : missing.length === 1 ? 'The rest came out great. Film just this one and you’re done.' : 'Film them one at a time. Everything else is saved.'}</Text>
        </View>
        {!!shotText(target) && <Text own style={{ fontSize: 24, lineHeight: 32, fontWeight: '600', color: color.ink }}>{shotText(target)}</Text>}
        <ErrorText message={error}/>{samples}
        <LineList owner={owner} project={p} lines={lines} open={openLine} onOpen={setOpenLine} busy={busy} pick={pick}/>
      </>, <><Button label={number ? `Film line ${number}` : 'Film it'} busy={busy} disabled={busy || Platform.OS !== 'ios'} onPress={() => filmMissing(target)}/>{edits()}</>, 'missing');
    }
    if (!latestExport) return frame(exporting || p.roll && !renderPaused
      ? <Working title="Putting it together" detail="Joining your best takes, cutting the pauses and adding captions." cancel={exporting ? cancelRender : undefined}/>
      : <Moment title="Ready when you are" detail="Every line is filmed. Next we’ll join them and add captions."><ErrorText message={error}/></Moment>,
      exporting || p.roll && !renderPaused ? undefined : <><Button label="Make my video" disabled={busy} onPress={() => void perform(render)}/>{edits()}</>, 'making');
    return frame(<>
      <FinishedVideo owner={owner} project={p} video={latestExport}>
        <Text accessibilityLiveRegion="polite" style={[styles.dim, { textAlign: 'center' }]}>{exporting ? 'Updating your video with the new takes' : upToDate ? 'Give it a watch.' : openLine ? 'We’ll update the video when you close this line.' : renderPaused || !p.roll ? 'You changed something since this one.' : 'Updating in a second'}</Text>
      </FinishedVideo>
      <ErrorText message={error}/>{samples}
      {!isWhole(p) && <View><Text style={styles.h2}>Your lines</Text><Text style={styles.dim}>Tap one to swap in another take.</Text>
        <LineList owner={owner} project={p} lines={lines} open={openLine} onOpen={setOpenLine} busy={busy} pick={pick}/></View>}
    </>, exporting ? <Button secondary label="Cancel update" onPress={cancelRender}/>
      : <>{upToDate ? <Button label="Post it" disabled={busy} onPress={() => setPublishing(latestExport.id)}/> : <Button label="Update my video" disabled={busy} onPress={() => { setOpenLine(null); void perform(render); }}/>}{edits()}</>, 'video');
  }
  const ready = !!p && p.shots.every(s => selected(p, s));
  const shotTakesAll = p && shot ? p.takes.filter(t => t.shotId === shot.id).reverse() : [];
  const roundButton = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  const importVideo = () => void perform(async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !shot) return;
    const asset = result.assets[0];
    if (!asset) throw new Error('No video was picked.');
    const imported = await importPickedVideo(asset.uri, Paths.cache.uri, {
      saveDraft,
      importMedia: uri => api.importMedia(id, shot.id, uri),
      removeTemporary: async uri => { const cached = new File(uri); if (cached.exists) cached.delete(); },
    });
    const saved = await api.save(changed(imported.value));
    if (current()) { setProject(saved); setPreview(null); if (imported.cleanupWarning) setError(imported.cleanupWarning); }
  });
  return (
    <InBlocks tone={mode === 'shots' && !away ? 'ice' : 'gold'}><Screen keeps title={mode === 'shots' && !away ? 'Record' : 'Editor'} header={<View style={{ paddingHorizontal: 22, minHeight: 52, flexDirection: 'row', alignItems: 'center' }}><Back
        label={away ? 'Back' : draftIssue ? 'Back to projects' : 'Back to your video'}
        disabled={busy}
        onPress={() => {
          if (busy) return;
          void perform(async () => {
            if (p&&(!draftIssue||draftStatus==='failed')) await saveDraft();
            if (away) { away(); return; }
            if (draftIssue || !p) { toLibrary(); return; }
            setPreview(null); setRenderPaused(false); setView('flow');
          });
        }}
      /></View>} scrollKey={`${mode}:${index}:${mode==='export'?`${previewExport?.id??latestExport?.id??''}:${playbackRequest}`:''}`} footer={p && shot ? <View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: 6 }}>
      {mode === 'shots' && (ready
        ? <Button label="Next: edit" disabled={busy} onPress={() => void perform(async () => { await saveDraft(); setMode('edit'); setPreview(null); })}/>
        : <Button label="Film this shot" testID="record-shot" disabled={busy || Platform.OS !== 'ios'} onPress={() => void perform(openCamera)}/>)}
      {mode === 'edit' && <Button label="Next: finish it" disabled={busy||nothingFilmed} onPress={() => void perform(async () => { await saveDraft(); setMode('export'); setPreview(null); })}/>}
      {mode === 'export' && (upToDate && latestExport && !exporting
        ? <Button label="Post it" disabled={busy} onPress={() => { setPreview(null); setPublishing(latestExport.id); }}/>
        : <Button busy={exporting} label={exporting ? 'Putting it together' : 'Make my video'} disabled={busy || !ready} onPress={() => void perform(async () => {
          setPreview(null); setExporting(true); cancelledRender.current = false;
          try {
            const result = await make(includeExportText);
            if (!current()) return;
            setProject(result); haptic('reward'); setWon(true);
            analytics.capture(owner, { event: 'mobile_export_completed' });
            setPreview(await api.uri(id, result.exports.at(-1)!.file));
          } catch (e) { if (!cancelledRender.current) throw e; }
          finally { if (current()) setExporting(false); }
        })}/>)}
    </View> : undefined}>
      {publishing && p && <PublishSheet key={`${owner}:${publishing}`} project={p} exportID={publishing} owner={owner} close={() => void perform(async()=>{const latest=await api.load(id);if(current()){setProject(latest);setPublishing(null);}})} />}
      <Clock light={inBlocks}/>
      {won && <Win title="Video made!" detail="It’s ready to post" closed={() => setWon(false)}/>}
      <Text own={!!p && !blank(p)} accessibilityRole="header" style={styles.h1}>{!p ? 'Opening your video' : blank(p) ? 'New video' : scriptDisplay(p.script.snapshot, p.script.title).title}</Text>
      <ErrorText message={error} />
      {!p&&!error&&<LoadingCard label="Opening your video"/>}
      {!p&&!!error&&<Button secondary label="Try again" disabled={busy} onPress={()=>void perform(load)}/>}
      {p && (
        <>
          {scriptDisplay(p.script.snapshot, p.script.title).example && <View style={[styles.pill, { borderRadius: 0 }]}><Text style={styles.pillText}>Example script, not written by AI</Text></View>}
          {p.takes.some((t) => t.kind === 'synthetic_fixture') && (
            <Text accessibilityRole="alert" style={styles.error}>Sample clip, not filmed with your camera</Text>
          )}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 6 }}>
            {(['shots', 'edit', 'export'] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                accessibilityLabel={m === 'shots' ? 'Film' : m === 'edit' ? 'Edit' : 'Finish'}
                accessibilityState={{ selected: mode === m, disabled: busy }}
                disabled={busy || mode === m}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', }}
                onPress={() => void perform(async () => { await saveDraft(); setMode(m); setPreview(null); })}
              ><Slab kind={mode === m ? 'chosen' : 'plain'}/><Text style={{ fontSize: 15, fontWeight: '600', color: mode === m ? color.bg : color.ink }}>{m === 'shots' ? 'Film' : m === 'edit' ? 'Edit' : 'Finish'}</Text></Pressable>
            ))}
          </View>
          {(!!draftIssue||draftStatus==='failed')&&<View style={{gap:10}}><ErrorText message={draftIssue}/>
            {draftRef.current&&<Button secondary label="Copy my changes" onPress={()=>{void Clipboard.setStringAsync(JSON.stringify(draftRef.current?.fields,null,2)).catch(()=>setError('Couldn’t copy your changes. They’re still on this iPhone.'));}}/>}
            {!!draftIssue&&draftRef.current&&<Button secondary label="Set them aside and carry on" disabled={busy} onPress={()=>void perform(retainDraft)}/>}
          </View>}
          {mode==='edit'&&!take&&!exporting&&<View style={{alignSelf:'center'}}><PlusTile label="Add a video" hint="From Files" width={Math.min(380,screenHeight*0.4)*9/16} ratio={9/16} busy={busy} disabled={busy||!!draftIssue||Platform.OS!=='ios'} onPress={importVideo}/></View>}
          {mode==='edit'&&take&&!preview&&!exporting&&<LocalPreview portrait key={owner+id+take.id} owner={owner} project={id} file={take.file} start={shot?.trimStart} end={shot?.trimEnd??take.duration??undefined} height={Math.min(380,screenHeight*0.4)}/>}
          {mode==='export'&&latestExport&&!publishing&&!exporting&&<LocalPreview portrait key={owner+id+(previewExport?.id??latestExport.id)} owner={owner} project={id} file={previewExport?.file??latestExport.file} height={Math.min(440,screenHeight*0.46)}/>}
          {mode !== 'export' && shot && (
            <>
              {mode==='edit'&&<View style={{gap:10}}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingVertical:4}}>
                  {timeline!.clips.map((clip,i)=>{const media=selected(p,p.shots[i]!),on=i===index;return <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={`Clip ${i+1}: ${shotText(p.shots[i]!)||clip.label}, ${clip.duration===null?'not filmed yet':clip.duration.toFixed(1)+' seconds'}`} accessibilityState={{selected:on,disabled:busy||on}} disabled={busy||on}
                    onPress={()=>void perform(async()=>{await saveDraft();setIndex(i);setPreview(null);})}
                    style={{width:128,minHeight:80,padding:12,gap:6}}><Slab kind={on?'chosen':'plain'}/>
                    <Text own numberOfLines={2} style={{fontSize:14,lineHeight:19,fontWeight:'600',color:on?color.onFill:color.ink}}>{shotText(p.shots[i]!)||(clip.label==='Untitled shot'?`clip ${i+1}`:clip.label)}</Text>
                    <Text style={{fontSize:14,fontVariant:['tabular-nums'],color:on?color.onFill:clip.duration===null?color.bad:color.dim}}>{clip.duration===null?'Not filmed yet':`${clip.duration.toFixed(1)}s${media?.kind==='imported'?' added':media?.kind==='synthetic_fixture'?' sample':''}`}</Text>
                  </Pressable>;})}
                </ScrollView>
                {timeline!.total!==null&&<Text style={[styles.dim,{fontVariant:['tabular-nums']}]}>{timeline!.total!.toFixed(1)} seconds in total</Text>}
              </View>}
              {mode==='shots'&&<View style={styles.bar}>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous beat" accessibilityState={{ disabled: busy || index === 0 }} disabled={busy || index === 0}
                  onPress={() => void perform(() => navigate(-1))} style={[roundButton, { opacity: index === 0 ? 0.3 : 1 }]}><Slab kind="plain"/><Sign name="left"/></Pressable>
                <Text style={[styles.body,{fontWeight:'600'}]}>Shot {index + 1} of {p.shots.length}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Next beat" accessibilityState={{ disabled: busy || index === p.shots.length - 1 }} disabled={busy || index === p.shots.length - 1}
                  onPress={() => void perform(() => navigate(1))} style={[roundButton, { opacity: index === p.shots.length - 1 ? 0.3 : 1 }]}><Slab kind="plain"/><Sign name="right"/></Pressable>
              </View>}
              {draftStatus!=='idle' && <Text accessibilityLiveRegion="polite" style={draftStatus==='failed'?styles.error:styles.dim}>
                {draftStatus==='saving'?'Saving your changes':draftStatus==='saved'?'Changes kept on this iPhone':'That change didn’t save. Keep this open.'}
              </Text>}
              {recoveredDraft&&!draftIssue&&<Text style={styles.dim}>These are your changes from last time. Tap save changes to use them.</Text>}
              {mode === 'shots' ? (
                <View style={{gap:14}}>
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="Spoken words"
                    multiline
                    style={{fontSize:18,lineHeight:26}}
                    value={draft.spoken}
                    onChangeText={(v) => updateDraft({ spoken: v })}
                    placeholder="What do you want to say?"
                  />
                  <Disclosure label="Filming notes" detail="Just for you, never in the video">
                  <View style={styles.spread}>
                  <Text style={styles.dim}>What happens in this shot</Text>
                  <TextInput editable={!busy&&!draftIssue} accessibilityLabel="Filming directions" multiline value={draft.visual} onChangeText={(v) => updateDraft({ visual: v })} placeholder="Hold it up to the camera"/>
                  <Text style={styles.dim}>Text idea</Text>
                  <TextInput editable={!busy&&!draftIssue} accessibilityLabel="On-screen text" multiline value={draft.onScreen} onChangeText={(v) => updateDraft({ onScreen: v })}/>
                  <Text style={styles.dim}>How long, in seconds</Text>
                  <TextInput editable={!busy&&!draftIssue} accessibilityLabel="Target seconds" keyboardType="decimal-pad" value={draft.target} onChangeText={(v) => updateDraft({ target: v })} placeholder="Up to you"/>
                  </View></Disclosure>
                  {ready && <Button secondary label="Film another take" disabled={busy || Platform.OS !== 'ios'} onPress={() => void perform(openCamera)}/>}
                  {Platform.OS === 'ios' && <Button secondary label="Use a video from Files" disabled={busy} onPress={importVideo}/>}
                  {__DEV__ && process.env.EXPO_PUBLIC_LOCAL_TEST === '1' && (
                    <Button
                      quiet
                      label="Use synthetic test clip"
                      disabled={busy}
                      onPress={() =>
                        void perform(async () => {
                          await saveDraft();
                          const next=await api.synthetic(id,shot.id,['red', 'green', 'blue'][index % 3]!);
                          const saved=await api.save(changed(next));
                          if(current())setProject(saved);
                        })
                      }
                    />
                  )}
                </View>
              ) : (
                <>
                  <View style={{gap:12}}>
                  <Text style={styles.h2}>Trim</Text>
                  <View style={{flexDirection:'row',gap:14}}>
                    {(['start','end'] as const).map(edge=><View key={edge} style={{flex:1,gap:8}}><Text style={styles.dim}>{edge==='start'?'Starts at':'Ends at'}, seconds</Text>
                      <TextInput editable={!busy&&!draftIssue} accessibilityLabel={`Trim ${edge} seconds`} style={{fontVariant:['tabular-nums']}} keyboardType="decimal-pad" value={draft[edge]} onChangeText={v=>updateDraft({[edge]:v})}/>
                      <View style={{flexDirection:'row',gap:8}}>
                        <Pressable accessibilityRole="button" accessibilityLabel={`${edge==='start'?'Start':'End'} a quarter second earlier`} disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim(edge,-0.25)} style={roundButton}><Slab kind="plain"/><Sign name="minus"/></Pressable>
                        <Pressable accessibilityRole="button" accessibilityLabel={`${edge==='start'?'Start':'End'} a quarter second later`} disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim(edge,0.25)} style={roundButton}><Slab kind="plain"/><Sign name="plus"/></Pressable>
                      </View>
                    </View>)}
                  </View>
                  <Button compact quiet label="Undo the trim" disabled={busy||!take?.duration||!!draftIssue} onPress={()=>updateDraft({start:String(take!.attempt?.start??0),end:String(take!.attempt?.end??take!.duration)})}/>
                  </View>
                  <Disclosure label="Captions and text" detail="Words on top of your video">
                  <View style={styles.spread}>
                  <SpeechEditor draft={draft} disabled={busy||!!draftIssue} available={!!take&&take.state==='ready'} latest={take?.speech?.cues} update={updateDraft} transcribe={()=>void perform(async()=>{
                    const saved=await saveDraft(),chosen=saved.shots.find(s=>s.id===shot.id)?.selectedTakeId;
                    if(!chosen)throw Error('Pick a take first.');
                    const result=await api.save(changed(await api.transcribe(id,shot.id,chosen)));
                    if(current()){setProject(result);setDraft(shotDraft(result,result.shots.find(s=>s.id===shot.id)!));}
                  })}/>
                  <Text style={styles.dim}>Or one caption for the whole clip</Text>
                  <TextInput editable={!busy&&!draftIssue} accessibilityLabel="Manual caption" multiline maxLength={280} value={draft.caption} onChangeText={(v) => updateDraft({ caption: v })} placeholder="Type a caption"/>
                  <ToggleRow label="Show this caption" detail="Captions from your voice replace it when they’re on." disabled={busy||!!draftIssue} value={draft.captionEnabled} onValueChange={(v) => updateDraft({ captionEnabled: v })}/>
                  <Text style={styles.dim}>Text at the top of the clip</Text>
                  <TextInput editable={!busy&&!draftIssue} testID="manual-overlay" accessibilityLabel="Manual top text overlay" multiline value={draft.overlayText} onChangeText={overlayText=>updateDraft({overlayText})} placeholder="Up to 140 characters"/>
                  </View></Disclosure>
                  <Disclosure label="Clip order" detail={`This is clip ${index+1} of ${p.shots.length}`}><View style={{flexDirection:'row',gap:8}}>
                    <Button secondary compact label="Move earlier" disabled={busy || index === 0} onPress={() => void perform(async () => {
                      const next = await saveDraft(); await save(move(next, shot.id, -1)); setIndex(index - 1);
                    })}/>
                    <Button secondary compact label="Move later" disabled={busy || index === p.shots.length - 1} onPress={() => void perform(async () => {
                      const next = await saveDraft(); await save(move(next, shot.id, 1)); setIndex(index + 1);
                    })}/>
                  </View></Disclosure>
                </>
              )}
              {draftStatus!=='idle'&&!draftIssue&&<Button secondary label="Save changes" disabled={busy} onPress={() => void perform(async () => { await saveDraft(); })}/>}
              <Disclosure key={`takes:${mode}`} label="Takes" detail={!shotTakesAll.length?'Nothing filmed for this shot yet':`${shotTakesAll.length} for this shot`} initialOpen={mode==='shots'&&shotTakesAll.length>0}>
              <View>
              {shotTakesAll.map((t) => {
                const using = t.id === shot.selectedTakeId, length = t.attempt ? t.attempt.end - t.attempt.start : t.duration;
                return <View key={t.id} style={{ gap: 10, paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.edge }}>
                  <View>
                    <Text style={[styles.body,{fontWeight:'600'}]}>{using ? 'In your video' : t.state==='archived' ? 'Put away' : t.rollWords&&!t.attempt ? 'The whole recording' : t.kind === 'synthetic_fixture' ? 'Sample clip' : t.kind === 'imported' ? 'Added from Files' : 'Take'}</Text>
                    <Text style={[styles.dim,{fontVariant:['tabular-nums']}]}>{length ? `${length.toFixed(1)}s, ` : ''}{new Date(t.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{t.hasAudio ? '' : ', no sound'}{t.interrupted ? ', got cut off' : ''}{t.state!=='ready'&&t.state!=='archived' ? ', can’t be played' : ''}</Text>
                  </View>
                  {t.state === 'ready' && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                    <Button secondary compact label="Play" disabled={busy} onPress={() => void perform(async () => setPreview(await api.uri(id, t.file)+'#'+t.id))}/>
                    {!using && <Button secondary compact label="Use this one" disabled={busy} onPress={() => void perform(async () => {
                      const next = await saveDraft();
                      await save(t.attempt ? pickAttempt(next, shot.id, t.id) : editShot(next, shot.id, { selectedTakeId: t.id, trimStart: 0, trimEnd: t.duration }));
                      setPreview(null);
                    })}/>}
                    <Button quiet compact label="Put away" disabled={busy} onPress={() => Alert.alert('Put this take away?', 'It stays on this iPhone and you can bring it back here.', [
                      { text: 'Keep it', style: 'cancel' },
                      { text: 'Put away', onPress: () => void perform(async () => {
                        const next = await saveDraft();
                        await save({
                          ...editShot(next, shot.id, { selectedTakeId: using ? null : shot.selectedTakeId }),
                          takes: next.takes.map((x) => x.id === t.id ? { ...x, state: 'archived' } : x),
                        });
                      }) },
                    ])}/>
                  </View>}
                  {t.state === 'archived' && <Button secondary compact label="Bring it back" disabled={busy} onPress={() => void perform(async () => {
                    const next=await saveDraft();
                    await save({ ...next, takes: next.takes.map((x) => x.id === t.id ? { ...x, state: 'ready' } : x) });
                  })}/>}
                </View>;
              })}
              </View></Disclosure>
              {preview && previewTake && <View style={{gap:12}}>
                <Preview key={preview} uri={preview.split('#')[0]!} start={previewSelected?shot.trimStart:previewTake.attempt?.start??0} end={previewSelected?shot.trimEnd??take?.duration??undefined:previewTake.attempt?.end??previewTake.duration??undefined} portrait={portraitPreview}/>
                <ToggleRow label="Show it cropped tall" detail="How it’ll look when it’s posted, without captions." value={portraitPreview} onValueChange={setPortraitPreview}/>
              </View>}
              {mode==='edit'&&<AIReview project={p} analyzing={analyzing} cancel={()=>{cancelledAnalysis.current=true;void api.cancel();}} busy={busy||!!draftIssue} analyze={()=>void perform(analyzeFootage)} decide={(suggestion,decision)=>void perform(()=>reviewDecision(suggestion,decision))} preview={()=>void perform(renderEditPreview)}/>}
              {mode==='edit'&&<AudioEditor key={`${owner}:${id}`} owner={owner} project={p} disabled={busy||!!publishing||exporting} apply={mix=>perform(async()=>{const saved=await saveDraft();await save({...saved,audioMix:mix});},true)} importTrack={(uri,agreed)=>perform(async()=>{const saved=await saveDraft();const next=await api.save(changed(await api.importAudio(id,uri,saved.revision,agreed)));if(current())setProject(next);},true)}/>}
              <Button quiet label="Add another clip" disabled={busy||!!draftIssue} onPress={()=>void perform(async()=>{const saved=await saveDraft();const next=await save(addRecordingSlot(saved,randomUUID));if(current()){setIndex(next.shots.length-1);setMode('shots');setPreview(null);}})}/>
              {retainedDrafts.length>0&&<Disclosure label="Set-aside changes" detail="Kept separately, not in your video"><View style={{gap:8}}>
                {retainedDrafts.map((entry,i)=><Button key={entry.id} secondary label={`Copy changes ${i+1}`} onPress={()=>void Clipboard.setStringAsync(JSON.stringify(entry.fields,null,2)).catch(()=>setError('Couldn’t copy your changes. They’re still on this iPhone.'))}/>)}</View></Disclosure>}
            </>
          )}
          {mode === 'export' && (
            <>
              {exporting
                ? <><Text accessibilityLiveRegion="polite" style={styles.body}>Keep lynxr open while we put it together.</Text>
                  <Button secondary label="Cancel" onPress={cancelRender}/></>
                : <>
                  <Text style={styles.dim}>{!ready ? `${missing.length === 1 ? 'One clip isn’t' : `${missing.length} clips aren’t`} filmed yet. Film ${missing.length === 1 ? 'it' : 'them'} first.` : upToDate ? 'Give it a watch.' : latestExport ? 'You changed something since this one.' : 'Everything’s filmed. Make the video when you’re ready.'}</Text>
                  <ToggleRow label="Show captions and text" disabled={busy} value={includeExportText} onValueChange={setIncludeExportText}
                    detail={includeExportText?'The words you saved will be in the video.':'Your captions are kept for later.'}/>
                  {upToDate && <Button secondary label="Make it again" disabled={busy || !ready} onPress={() => void perform(async () => {
                    setPreview(null); setExporting(true); cancelledRender.current = false;
                    try { const result = await make(includeExportText); if (current()) setProject(result); analytics.capture(owner, { event: 'mobile_export_completed' }); }
                    catch (e) { if (!cancelledRender.current) throw e; }
                    finally { if (current()) setExporting(false); }
                  })}/>}
                </>}
              {p.exports.length > 0 && <Disclosure label="Every version" detail={`${p.exports.filter(e=>e.status==='done').length} finished`}>
              <View>
              {[...p.exports].reverse().map((e) => (
                <View key={e.id} style={{ gap: 10, paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.edge }}>
                  <Text style={[styles.body,{fontVariant:['tabular-nums']}]}>{e.status === 'done' ? `${e.duration?.toFixed(1) ?? '?'} seconds, ${e.width ?? '?'} × ${e.height ?? '?'}` : e.status === 'running' ? 'Still going' : 'Didn’t finish'}</Text>
                  {!!e.reason && <Text style={styles.dim}>{e.reason}</Text>}
                  {e.status === 'done' && <View style={{flexDirection:'row',gap:8}}>
                    <Button secondary compact label="Play" disabled={busy} onPress={() => void perform(async () => { setPreview(await api.uri(id, e.file)); setPlaybackRequest(n => n + 1); })}/>
                    <Button secondary compact label="Post this one" disabled={busy} onPress={() => { setPreview(null); setPublishing(e.id); }}/>
                  </View>}
                </View>
              ))}
              </View></Disclosure>}
              <PerformanceReview project={p} busy={busy} save={url=>void perform(async()=>{const saved=await saveDraft();const e=saved.exports.filter(e=>e.status==='done').at(-1);if(!e)throw Error('Make your video first.');await save(reportPublication(saved,e.id,url,randomUUID(),new Date().toISOString()));})} view={url=>void perform(async()=>{await WebBrowser.openBrowserAsync(url);})}/>
              <Disclosure label="Space on this iPhone" detail="Your clips and videos live here"><View style={{gap:10}}>
                <Button secondary label="Check free space" disabled={busy} onPress={() => void perform(async () => setFree(await api.freeBytes()))}/>
                {free !== null && <Text style={styles.dim}>{(free / 1024 / 1024 / 1024).toFixed(1)} GB free. We never delete your clips for you. Deleting lynxr erases them, so save your videos first.</Text>}
              </View></Disclosure>
            </>
          )}
          {campaign&&<Disclosure label="Brand brief" detail="What they asked for"><View style={styles.spread}><Text style={styles.dim}>{campaign.notice}</Text>{campaign.rows.map(field=><Text own key={field.key} selectable style={styles.dim}>{field.label}: {field.value}</Text>)}</View></Disclosure>}
        </>
      )}
    </Screen></InBlocks>
  );
}
