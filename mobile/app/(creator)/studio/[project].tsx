import {PerformanceReview} from '../../../src/studio/PerformanceReview';
import {reportPublication} from '../../../src/studio/intelligence';
import * as WebBrowser from 'expo-web-browser';
import {AIReview} from '../../../src/studio/AIReview';
import {buildEditPlan,decideEdit} from '../../../src/studio/recommendations';
import {SpeechEditor} from '../../../src/studio/SpeechEditor';
import {templateContext} from '../../../../shared/campaign';
import { analytics } from '../../../src/analytics';
import { Text, Field as TextInput } from '../../../src/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Platform, Pressable, ScrollView, Switch, useWindowDimensions, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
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
import { Back, Button, color, Disclosure, ErrorText, Icon, LoadingCard, ToggleRow, Screen, styles } from '../../../src/ui';

export default function Studio() {
  const { project: id } = useLocalSearchParams<{ project: string }>();
  const owner = useSession()!.user.id;
  const {height: screenHeight} = useWindowDimensions();
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [p, setProject] = useState<Project | null>(null);
  const [index, setIndex] = useState(0);
  const restoredStage=useRef<string|null>(null);
  const [mode, setMode] = useState<'shots' | 'edit' | 'export'>('shots');
  useEffect(()=>{if(p&&p.ownerId===owner&&p.id===id&&restoredStage.current!==owner+id){restoredStage.current=owner+id;if(p.workflow)setMode(p.workflow.stage==='film'?'shots':p.workflow.stage);}},[p,owner,id]);
  const hasProject = p !== null;
  useEffect(() => {
    if (hasProject) analytics.capture(owner, { event: 'mobile_studio_stage_viewed', stage: mode });
  }, [owner, mode, hasProject]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelledAnalysis=useRef(false);
  const [analyzing,setAnalyzing]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [includeExportText,setIncludeExportText]=useState(false);
  useEffect(()=>setIncludeExportText(false),[owner,id]);
  const lock = useRef(false);
  const activeOperation=useRef<symbol|null>(null);
  const alive = useRef(true);
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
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
  const previewTake=p?.takes.find(t=>preview?.endsWith('/'+t.file));
  const previewSelected=!!previewTake&&previewTake.id===shot?.selectedTakeId;
  const load = useCallback(async () => {
    const flushed=await journal.flush().then(()=>true,()=>false);
    const [project,saved]=await Promise.allSettled([api.load(id),api.readEditorDraft(id)]);
    if(!alive.current||context.current.owner!==owner||context.current.id!==id)return;
    if(project.status==='rejected')throw project.reason;
    const data=project.value;
    if(saved.status==='rejected') {
      setMode('edit');
      setDraftIssue(saved.reason instanceof Error?saved.reason.message:'Couldn’t read the local editing draft. Existing project and media retained.');
    } else {
      const pending=draftRef.current?.state==='pending'?draftRef.current:saved.value?.state==='pending'?saved.value:null;
      if(pending) {
        draftRef.current=pending;
        setRecoveredDraft(true);
        const at=data.shots.findIndex(s=>s.id===pending.shotId);
        if(pending.ownerId!==owner||pending.projectId!==id||at<0||pending.baseRevision!==data.revision) {
          setMode('edit');
          setDraftIssue('The saved editing draft belongs to an older project revision. Your draft, project and all media are retained. Copy the retained edits before reviewing the current project.');
        } else {
          setIndex(at);setMode('edit');setDraft(pending.fields);setDraftStatus(flushed?'saved':'failed');setDraftIssue(null);
        }
      } else setDraftIssue(null);
    }
    setProject(data);
    try {const retained=await api.retainedEditorDrafts(id);if(current())setRetainedDrafts(retained);}
    catch {if(current())setError('Couldn’t list retained edits. Existing drafts remain on this iPhone.');}
  }, [api,id,journal,owner]);
  useEffect(() => {
    alive.current = true;
    activeOperation.current=null;lock.current=false;setBusy(false);setError(null);setPreview(null);setCamera(false);setPublishing(null);
    draftRef.current=null;setProject(null);setIndex(0);setDraftIssue(null);setDraftStatus('idle');setRecoveredDraft(false);setRetainedDrafts([]);
    void load().catch((e) => {if(current())setError(e.message);});
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {void journal.flush().catch(()=>{});void api.cancel();}
      else if(!lock.current)void load().catch((e) => {if(current())setError(e.message);});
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
      .catch(()=>{if(current()&&draftRef.current?.id===snapshot.id){setDraftStatus('failed');setError('Couldn’t save the local editing draft. Keep this view open and copy your edits. Existing project and media are retained.');}});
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
            : 'Couldn’t complete the studio operation.',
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
    const saved = await api.save(next);
    if (current()) setProject(saved);
    return saved;
  }
  async function saveDraft() {
    if (!p || !shot) throw new Error('Project is not open.');
    if(draftIssue)throw new Error(draftIssue);
    const pending=draftRef.current;
    if(pending && (pending.baseRevision!==p.revision||pending.shotId!==shot.id)){setDraftIssue('Project changed. Your local editing draft is retained for review.');throw Error('Project changed. Your local editing draft is retained for review.');}
    const next=applyShotDraft(p,shot,draft);
    await journal.flush();
    const saved=await save(next);
    if(pending) {
      try {
        if(!await journal.acknowledge(pending.id,saved.revision)||draftRef.current?.id!==pending.id)
          throw Error('A newer local draft remains. Your saved project and draft are retained for review.');
      } catch(e) {
        if(current())setDraftIssue(e instanceof Error?e.message:'Draft acknowledgement failed. Your project and edits are retained.');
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
      if(!current())throw Error('Your account changed.');
      if(cancelledAnalysis.current)throw Error('Analysis cancelled. Completed measurements are retained.');
      if(!t.analysis){try{next=await api.analyzeTake(id,t.id);if(current())setProject(next);}catch(e){notices.push(e instanceof Error?e.message:'A take could not be measured.');}}
      if(!cancelledAnalysis.current&&next.shots.some(s=>s.selectedTakeId===t.id)&&!t.speech&&t.hasAudio&&(t.duration??Infinity)<=60.1){
        try{next=await api.transcribe(id,t.shotId,t.id);if(current())setProject(next);}catch(e){notices.push(e instanceof Error?e.message:'A take could not be transcribed.');}
      }
    }
    if(cancelledAnalysis.current)throw Error('Analysis cancelled. Completed measurements are retained.');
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
    try{const result=await api.export(id,true);if(current()){setProject(result);setIncludeExportText(true);const last=result.exports.at(-1)!;setPreview(await api.uri(id,last.file));setMode('export');}}
    finally{if(current())setExporting(false);}
  }
  async function retainDraft() {
    const pending=draftRef.current;
    if(!p||!shot||!pending)return;
    await journal.flush();
    if(!await api.retainEditorDraft(id,pending.id))throw Error('The local draft changed. Reopen the project before reviewing it.');
    if(!current())return;
    draftRef.current=null;setDraftIssue(null);setDraftStatus('idle');setRecoveredDraft(false);
    setDraft(shotDraft(p,shot));
    const retained=await api.retainedEditorDrafts(id);if(current())setRetainedDrafts(retained);
  }
  function quickTrim(boundary:'start'|'end',delta:number) {
    try {if(take?.duration)updateDraft(nudgeTrim(draft,take.duration,boundary,delta));}
    catch(e) {setError(e instanceof Error?e.message:'Check the trim boundaries.');}
  }
  async function navigate(delta: number) {
    await saveDraft();
    setPreview(null);
    setIndex(index + delta);
  }
  async function openCamera() {
    await saveDraft();
    if (!(await api.permissions()))
      throw new Error(
        'Camera and microphone permission are needed to record. Enable them in iOS Settings.',
      );
    // Ask before the viewfinder mounts so the permission sheet cannot interrupt a take.
    await api.speech().catch(() => undefined);
    setPreview(null);
    setCamera(true);
  }
  if (camera && p && shot)
    return (<>
      <Stack.Screen options={{ statusBarStyle: 'light', orientation: 'portrait' }} />
      <Recorder
        owner={owner}
        project={id}
        shot={shot}
        position={index + 1}
        total={p.shots.length}
        close={() => {
          setCamera(false);
          void perform(load);
        }}
        saved={() => {
          setPreview(null);
          void perform(load);
        }}
        previous={index > 0 ? () => setIndex(index - 1) : undefined}
        next={
          index < p.shots.length - 1 ? () => setIndex(index + 1) : undefined
        }
      />
    </>);
  return (
    <Screen scrollKey={`${mode}:${index}:${mode==='export'?`${previewExport?.id??latestExport?.id??''}:${playbackRequest}`:''}`} footer={p && shot ? <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.edge }}>
      <Text accessibilityLiveRegion="polite" style={[styles.dim, { textAlign: 'center', fontSize: 12 }]}>{p.shots.filter(s => selected(p, s)).length} of {p.shots.length} shots ready · originals retained</Text>
      {mode === 'shots' && p.shots.every(s => selected(p, s)) && <Button label="Continue to edit" disabled={busy} onPress={() => void perform(async () => { const saved=await saveDraft(); await save({...saved,workflow:{version:1,stage:'edit',updatedAt:new Date().toISOString()}}); setMode('edit'); setPreview(null); })} />}
      {mode==='export'&&latestExport&&<Button label="Save or share video" disabled={busy} onPress={()=>{setPreview(null);setPublishing(latestExport.id);}}/>}
      {mode === 'edit' && <Button label="Review export" disabled={busy} onPress={() => void perform(async () => { const saved=await saveDraft(); await save({...saved,workflow:{version:1,stage:'export',updatedAt:new Date().toISOString()}}); setMode('export'); setPreview(null); })} />}
      {mode==='shots' && <Button label="Record with prompter" testID="record-shot" secondary={mode !== 'shots' || p.shots.every(s => selected(p, s))}
        disabled={busy || Platform.OS !== 'ios'} onPress={() => void perform(openCamera)} />}
    </View> : undefined}>
      {publishing && p && <PublishSheet key={`${owner}:${publishing}`} project={p} exportID={publishing} owner={owner} close={() => void perform(async()=>{const latest=await api.load(id);if(current()){setProject(latest);setPublishing(null);}})} />}
      <Stack.Screen options={{ statusBarStyle: 'light', orientation: 'default' }} />
      <Back
        label="Back to projects"
        disabled={busy}
        onPress={() => {
          if (busy) return;
          void perform(async () => {
            if (p&&(!draftIssue||draftStatus==='failed')) await saveDraft();
            router.replace('/projects');
          });
        }}
      />
      <Text accessibilityRole="header" style={[styles.h1,{fontSize:22,lineHeight:28}]}>{p ? scriptDisplay(p.script.snapshot, p.script.title).title : 'Opening your project…'}</Text>
      <ErrorText message={error} />
      {!p&&!error&&<LoadingCard label="Preparing your recording project…"/>}
      {p && (
        <>
          <Text style={styles.dim}>
            {p.shots.length} shots ·{' '}
            {p.script.intendedDuration === null
              ? 'Untimed script'
              : `${p.script.intendedDuration}s script`}
            {' · '}On this iPhone
          </Text>
          {scriptDisplay(p.script.snapshot, p.script.title).example && <View style={styles.pill}><Text style={styles.pillText}>Example script · not AI-generated</Text></View>}
          {p.takes.some((t) => t.kind === 'synthetic_fixture') && (
            <Text accessibilityRole="alert" style={styles.error}>
              Example media · not recorded with your camera
            </Text>
          )}
          {campaign&&<View style={styles.card}><Text style={styles.h2}>Campaign brief snapshot</Text><Text style={styles.dim}>{campaign.notice}</Text>{campaign.rows.map(field=><Text key={field.key} selectable style={styles.dim}>{field.label}: {field.value}</Text>)}</View>}
          <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: color.softInk }}>
            {(['shots', 'edit', 'export'] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityLabel={m === 'shots' ? 'Shots' : m === 'edit' ? 'Edit clips' : 'Export'}
                accessibilityState={{ selected: mode === m, disabled: busy }}
                disabled={busy || mode === m}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: mode === m ? color.fill : 'transparent' }}
                onPress={() =>
                  void perform(async () => {
                    const saved=await saveDraft();
                    await save({...saved,workflow:{version:1,stage:m==='shots'?'film':m,updatedAt:new Date().toISOString()}});
                    setMode(m);
                    setPreview(null);
                  })
                }
              ><Text style={{ fontSize: 14, fontWeight: '600', color: mode === m ? color.onFill : color.dim }}>{m === 'shots' ? 'Record' : m === 'edit' ? 'Edit' : 'Export'}</Text></Pressable>
            ))}
          </View>
          {mode!=='export'&&<Button secondary label="Add clip · record or import" disabled={busy||!!draftIssue} onPress={()=>void perform(async()=>{const saved=await saveDraft();const next=await save(addRecordingSlot(saved,randomUUID));if(current()){setIndex(next.shots.length-1);setMode('shots');setPreview(null);}})}/>}
          {mode==='edit'&&<AIReview project={p} analyzing={analyzing} cancel={()=>{cancelledAnalysis.current=true;void api.cancel();}} busy={busy||!!draftIssue} analyze={()=>void perform(analyzeFootage)} decide={(suggestion,decision)=>void perform(()=>reviewDecision(suggestion,decision))} preview={()=>void perform(renderEditPreview)}/>}
          {mode==='edit'&&take&&!preview&&!exporting&&<LocalPreview key={owner+id+take.id} owner={owner} project={id} file={take.file} start={shot?.trimStart} end={shot?.trimEnd??take.duration??undefined} height={Math.min(280,screenHeight*0.33)}/>}
          {mode==='export'&&latestExport&&!publishing&&!exporting&&<LocalPreview key={owner+id+(previewExport?.id??latestExport.id)} owner={owner} project={id} file={previewExport?.file??latestExport.file} height={Math.min(300,screenHeight*0.35)}/>}
          {mode !== 'export' && shot && (
            <>
              <View style={styles.bar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous beat"
                  accessibilityState={{ disabled: busy || index === 0 }}
                  disabled={busy || index === 0}
                  onPress={() => void perform(() => navigate(-1))}
                  style={{ minWidth: 44, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel, opacity: index === 0 ? 0.3 : 1 }}
                ><Text style={{ color: color.ink, fontSize: 26 }}>‹</Text></Pressable>
                <Text style={styles.kicker}>
                  Shot {index + 1} of {p.shots.length}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next beat"
                  accessibilityState={{ disabled: busy || index === p.shots.length - 1 }}
                  disabled={busy || index === p.shots.length - 1}
                  onPress={() => void perform(() => navigate(1))}
                  style={{ minWidth: 44, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel, opacity: index === p.shots.length - 1 ? 0.3 : 1 }}
                ><Text style={{ color: color.ink, fontSize: 26 }}>›</Text></Pressable>
              </View>
              {draftStatus!=='idle' && <Text accessibilityLiveRegion="polite" style={draftStatus==='failed'?styles.error:styles.dim}>
                {draftStatus==='saving'?'Saving local draft…':draftStatus==='saved'?'Local draft saved on this iPhone':'Local draft save failed — keep this view open'}
              </Text>}
              {recoveredDraft&&<Text style={styles.dim}>Recovered unsaved local edits. Save shot edits to apply them to the project.</Text>}
              {(!!draftIssue||draftStatus==='failed')&&<View style={styles.card}><ErrorText message={draftIssue}/>
                {draftRef.current&&<Button secondary label="Copy retained edits" onPress={()=>{void Clipboard.setStringAsync(JSON.stringify(draftRef.current?.fields,null,2)).catch(()=>setError('Couldn’t copy the retained draft. It remains on this iPhone.'));}}/>}
                {!!draftIssue&&draftRef.current&&<Button secondary label="Keep current project and retain draft" disabled={busy} onPress={()=>void perform(retainDraft)}/>}
              </View>}
              {retainedDrafts.length>0&&<View style={styles.card}><Text style={styles.h2}>Retained edits · {retainedDrafts.length}</Text><Text style={styles.dim}>These edits were kept separately and have not been applied.</Text>
                {retainedDrafts.map((entry,i)=><Button key={entry.id} secondary label={`Copy retained draft ${i+1}`} onPress={()=>void Clipboard.setStringAsync(JSON.stringify(entry.fields,null,2)).catch(()=>setError('Couldn’t copy these retained edits. The original remains on this iPhone.'))}/>)}</View>}
              {mode==='edit'&&<View style={{gap:10}}><View style={styles.bar}><Text style={styles.kicker}>Clip overview</Text><Text style={styles.mono}>{timeline!.total===null?'Take required':`${timeline!.total!.toFixed(2)}s assembled`}</Text></View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingBottom:4}}>
                  {timeline!.clips.map((clip,i)=>{const media=selected(p,p.shots[i]!);return <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={`${i===index?'✓ ':''}Clip ${i+1}: ${clip.label} · ${clip.duration===null?'take required':clip.duration.toFixed(2)+'s'}`} accessibilityState={{selected:i===index,disabled:busy||i===index}} disabled={busy||i===index}
                    onPress={()=>void perform(async()=>{await saveDraft();setIndex(i);setPreview(null);})}
                    style={{width:112,minHeight:80,padding:12,gap:6,borderRadius:12,borderWidth:1,borderColor:i===index?'#ff9f2e':color.edge,backgroundColor:color.panel}}>
                    <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={styles.mono}>{String(i+1).padStart(2,'0')}</Text><Icon name={media?.kind==='camera'?'video':media?'film':'plus'} fallback="▷" size={16} tint={color.dim}/></View>
                    <Text numberOfLines={1} style={{fontSize:14,fontWeight:'600'}}>{clip.label}</Text><Text style={styles.pillText}>{clip.duration===null?'Pending':`${clip.duration.toFixed(2)}s · ${media?.kind==='imported'?'Imported':media?.kind==='synthetic_fixture'?'Example':'Recorded'}`}</Text>
                  </Pressable>;})}
                </ScrollView>
              </View>}
              <Text style={styles.h2}>{shot.label}</Text>
              <Text style={styles.mono}>
                Script timing ·{' '}
                {shot.startSeconds === null
                  ? 'No timing supplied'
                  : `${shot.startSeconds}–${shot.endSeconds}s`}
              </Text>
              {mode === 'shots' ? (
                <View style={styles.card}>
                  <Text style={styles.kicker}>Spoken words</Text>
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="Spoken words"
                    multiline
                    style={styles.input}
                    value={draft.spoken}
                    onChangeText={(v) => updateDraft({ spoken: v })}
                    placeholder="Add your spoken words"
                  />
                  <Disclosure label="Filming notes & timing" detail={draft.visual || 'Optional directions for this shot'}>
                  <View style={styles.spread}>
                  <Text style={styles.kicker}>Filming notes</Text>
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="Filming directions"
                    multiline
                    style={styles.input}
                    value={draft.visual}
                    onChangeText={(v) => updateDraft({ visual: v })}
                    placeholder="What should happen in this shot?"
                  />
                  <Text style={styles.kicker}>Filming text suggestion · not rendered</Text>
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="On-screen text"
                    multiline
                    style={styles.input}
                    value={draft.onScreen}
                    onChangeText={(v) => updateDraft({ onScreen: v })}
                  />
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="Target seconds"
                    style={[styles.input, styles.mono]}
                    keyboardType="decimal-pad"
                    value={draft.target}
                    onChangeText={(v) => updateDraft({ target: v })}
                    placeholder="Target length in seconds (optional)"
                  />
                  </View></Disclosure>
                  {__DEV__ && process.env.EXPO_PUBLIC_LOCAL_TEST === '1' && (
                    <Button
                      secondary
                      label="Use synthetic test clip"
                      disabled={busy}
                      onPress={() =>
                        void perform(async () => {
                          await saveDraft();
                          setProject(
                            await api.synthetic(
                              id,
                              shot.id,
                              ['red', 'green', 'blue'][index % 3]!,
                            ),
                          );
                        })
                      }
                    />
                  )}
                  {Platform.OS === 'ios' && <Button
                    secondary
                    label="Import video for this shot"
                    disabled={busy}
                    onPress={() => void perform(async () => {
                      const result = await DocumentPicker.getDocumentAsync({
                        type: 'video/*',
                        copyToCacheDirectory: true,
                        multiple: false,
                      });
                      if (result.canceled) return;
                      const asset = result.assets[0];
                      if (!asset) throw new Error('No video was selected.');
                      const imported = await importPickedVideo(asset.uri,Paths.cache.uri,{
                        saveDraft,
                        importMedia:uri=>api.importMedia(id,shot.id,uri),
                        removeTemporary:async uri=>{const cached=new File(uri);if(cached.exists)cached.delete();},
                      });
                      if(current()) {setProject(imported.value);setPreview(null);if(imported.cleanupWarning)setError(imported.cleanupWarning);}
                    })}
                  />}
                  {Platform.OS === 'ios' && <Text style={styles.dim}>The selected MOV/MP4 is copied into this private project; your original stays unchanged.</Text>}
                </View>
              ) : (
                <View style={styles.card}>
                  <Text style={styles.dim}>
                    Trim your clip. Final output is cropped to 9:16.
                  </Text>
                  <View style={{flexDirection:'row',gap:12}}>
                    <View style={{flex:1,gap:8}}><Text style={styles.kicker}>Start · seconds</Text>
                      <TextInput editable={!busy&&!draftIssue} accessibilityLabel="Trim start seconds" style={[styles.input,styles.mono,{fontSize:16}]} keyboardType="decimal-pad" value={draft.start} onChangeText={v=>updateDraft({start:v})}/>
                      <View style={{flexDirection:'row',gap:8}}><Button compact secondary label="−" accessibilityLabel="Start earlier −0.25s" disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim('start',-0.25)}/><Button compact secondary label="+" accessibilityLabel="Start later +0.25s" disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim('start',0.25)}/></View>
                    </View>
                    <View style={{flex:1,gap:8}}><Text style={styles.kicker}>End · seconds</Text>
                      <TextInput editable={!busy&&!draftIssue} accessibilityLabel="Trim end seconds" style={[styles.input,styles.mono,{fontSize:16}]} keyboardType="decimal-pad" value={draft.end} onChangeText={v=>updateDraft({end:v})}/>
                      <View style={{flexDirection:'row',gap:8}}><Button compact secondary label="−" accessibilityLabel="End earlier −0.25s" disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim('end',-0.25)}/><Button compact secondary label="+" accessibilityLabel="End later +0.25s" disabled={busy||!take||!!draftIssue} onPress={()=>quickTrim('end',0.25)}/></View>
                    </View>
                  </View>
                  <Text style={styles.dim}>Adjust in 0.25-second steps.</Text>
                  <Button compact secondary label="Use full selected take" disabled={busy||!take?.duration||!!draftIssue} onPress={()=>updateDraft({start:'0',end:String(take!.duration)})}/>
                  <Disclosure label="Captions & text" detail="Optional · export stays clean unless you include text">
                  <View style={styles.spread}>
                  <SpeechEditor draft={draft} disabled={busy||!!draftIssue} available={!!take&&take.state==='ready'} latest={take?.speech?.cues} update={updateDraft} transcribe={()=>void perform(async()=>{
                    const saved=await saveDraft(),chosen=saved.shots.find(s=>s.id===shot.id)?.selectedTakeId;
                    if(!chosen)throw Error('Select a playable take first.');
                    const result=await api.transcribe(id,shot.id,chosen);
                    if(current()){setProject(result);setDraft(shotDraft(result,result.shots.find(s=>s.id===shot.id)!));}
                  })}/>
                  <Text style={styles.kicker}>
                    Manual whole-shot caption (not speech aligned)
                  </Text>
                  <TextInput
                    editable={!busy&&!draftIssue}
                    accessibilityLabel="Manual caption"
                    multiline
                    maxLength={280}
                    style={styles.input}
                    value={draft.caption}
                    onChangeText={(v) => updateDraft({ caption: v })}
                  />
                  <Switch
                    disabled={busy||!!draftIssue}
                    accessibilityLabel="Include manual caption"
                    value={draft.captionEnabled}
                    onValueChange={(v) =>
                      updateDraft({ captionEnabled: v })
                    }
                  />
                  <Text style={styles.kicker}>Manual top text overlay · rendered in MP4</Text>
                  <TextInput editable={!busy&&!draftIssue} testID="manual-overlay" accessibilityLabel="Manual top text overlay" multiline style={styles.input} value={draft.overlayText} onChangeText={overlayText=>updateDraft({overlayText})} placeholder="Optional top text, up to 140 characters"/>
                  <Text style={styles.dim}>Manual captions and top text span the trimmed clip. Enabled speech captions replace the manual caption using reviewed timing. Filming directions remain notes.</Text>
                  </View></Disclosure>
                  <View style={styles.bar}>
                    <Button
                      secondary
                      compact
                      label="Move clip earlier"
                      disabled={busy || index === 0}
                      onPress={() =>
                        void perform(async () => {
                          const next = await saveDraft();
                          await save(move(next, shot.id, -1));
                          setIndex(index - 1);
                        })
                      }
                    />
                    <Button
                      secondary
                      compact
                      label="Move clip later"
                      disabled={busy || index === p.shots.length - 1}
                      onPress={() =>
                        void perform(async () => {
                          const next = await saveDraft();
                          await save(move(next, shot.id, 1));
                          setIndex(index + 1);
                        })
                      }
                    />
                  </View>
                </View>
              )}
              <Button
                secondary
                label="Save shot edits"
                disabled={busy}
                onPress={() =>
                  void perform(async () => {
                    await saveDraft();
                  })
                }
              />
              <Text style={styles.dim}>Drafts save on this iPhone. Save or switch clips to apply valid edits.</Text>
              <Disclosure label={`Takes · ${p.takes.filter(t=>t.shotId===shot.id).length}`} detail={take ? 'Selected take retained · preview or change takes' : 'Record or import footage for this shot'} initialOpen={mode==='shots'}>
              <View style={styles.spread}>
              <Text style={styles.h2}>
                Takes · {p.takes.filter((t) => t.shotId === shot.id).length}
              </Text>
              {p.takes
                .filter((t) => t.shotId === shot.id)
                .reverse()
                .map((t) => (
                  <View key={t.id} style={styles.card}>
                    <Text style={styles.body}>
                      {t.id === shot.selectedTakeId ? 'Selected' : 'Take'} ·{' '}
                      {t.state} · {t.duration?.toFixed(2) ?? '?'}s{' '}
                      {t.interrupted ? '· recovered/interrupted' : ''}
                    </Text>
                    <Text style={styles.dim}>{new Date(t.createdAt).toLocaleString()}</Text>
                    <Text style={styles.dim}>
                      {t.kind === 'synthetic_fixture' ? 'Example media' : t.kind === 'imported' ? 'Imported video' : 'Camera recording'} ·{' '}
                      {t.hasAudio ? 'With sound' : 'No sound'}
                    </Text>
                    {t.state === 'ready' && (
                      <>
                        <Button
                          secondary
                          label="Preview take"
                          disabled={busy}
                          onPress={() =>
                            void perform(async () =>
                              setPreview(await api.uri(id, t.file)),
                            )
                          }
                        />
                        <Button
                          secondary
                          compact
                        label={t.id === shot.selectedTakeId ? 'Selected take' : 'Select this take'}
                          disabled={busy || t.id === shot.selectedTakeId}
                          onPress={() =>
                            void perform(async () => {
                              const next = await saveDraft();
                              await save(
                                editShot(next, shot.id, {
                                  selectedTakeId: t.id,
                                  trimStart: 0,
                                  trimEnd: t.duration,
                                }),
                              );
                              setPreview(null);
                            })
                          }
                        />
                        <Button
                          secondary
                          label="Archive take"
                          disabled={busy}
                          onPress={() =>
                            Alert.alert(
                              'Remove this take?',
                              'It will be archived in this project; the only copy is not erased. You can restore it here.',
                              [
                                { text: 'Keep', style: 'cancel' },
                                {
                                  text: 'Archive',
                                  onPress: () =>
                                    void perform(async () => {
                                      const next = await saveDraft();
                                      await save({
                                        ...editShot(next, shot.id, {
                                          selectedTakeId:
                                            t.id === shot.selectedTakeId
                                              ? null
                                              : shot.selectedTakeId,
                                        }),
                                        takes: next.takes.map((x) =>
                                          x.id === t.id
                                            ? { ...x, state: 'archived' }
                                            : x,
                                        ),
                                      });
                                    }),
                                },
                              ],
                            )
                          }
                        />
                      </>
                    )}
                    {t.state === 'archived' && (
                      <Button
                        secondary
                        label="Restore archived take"
                        disabled={busy}
                        onPress={() =>
                          void perform(async () => {
                            const next=await saveDraft();
                            await save({
                              ...next,
                              takes: next.takes.map((x) =>
                                x.id === t.id ? { ...x, state: 'ready' } : x,
                              ),
                            });
                          })
                        }
                      />
                    )}
                  </View>
                ))}
              </View></Disclosure>
              {preview && <>
                <View style={styles.bar}><Button compact secondary label="Source framing" disabled={!portraitPreview} onPress={()=>setPortraitPreview(false)}/><Button compact secondary label="9:16 center crop" disabled={portraitPreview} onPress={()=>setPortraitPreview(true)}/></View>
                <Text style={styles.dim}>Framing preview only. The selected take uses its saved trim; other takes play in full. Manual captions and overlays appear in finished MP4 playback.</Text>
                <Preview key={preview} uri={preview} start={previewSelected?shot.trimStart:0} end={previewSelected?shot.trimEnd??take?.duration??undefined:previewTake?.duration??undefined} portrait={portraitPreview}/>
              </>}
            </>
          )}
          {mode==='edit'&&<AudioEditor key={`${owner}:${id}`} owner={owner} project={p} disabled={busy||camera||!!publishing||exporting} apply={mix=>perform(async()=>{const saved=await saveDraft();await save({...saved,audioMix:mix});},true)} importTrack={(uri,agreed)=>perform(async()=>{const saved=await saveDraft();const next=await api.importAudio(id,uri,saved.revision,agreed);if(current())setProject(next);},true)}/>}
          {mode==='export'&&<PerformanceReview project={p} busy={busy} save={url=>void perform(async()=>{const saved=await saveDraft();const e=saved.exports.filter(e=>e.status==='done').at(-1);if(!e)throw Error('Export your video first.');await save(reportPublication(saved,e.id,url,randomUUID(),new Date().toISOString()));})} view={url=>void perform(async()=>{await WebBrowser.openBrowserAsync(url);})}/>}
          {mode === 'export' && (
            <>
              <Text style={styles.h2}>Your finished video</Text>
              <Text style={styles.kicker}>Vertical video · High quality</Text>
              <Text style={styles.dim}>
                Clean by default. Your trims and reviewed pause cuts are included. Previous exports stay on this iPhone.
              </Text>
              <ToggleRow label="Include captions and text overlays" disabled={busy} value={includeExportText} onValueChange={setIncludeExportText}
                detail={includeExportText?'Saved text is included. Review it in Edit clips first.':'Off · your saved text edits are kept.'}/>
              {p.shots.map((s, i) => (
                <Text key={s.id} style={styles.body}>
                  {i + 1}. {s.label} ·{' '}
                  {selected(p, s)
                    ? `${s.trimStart.toFixed(2)}–${(s.trimEnd ?? selected(p, s)!.duration ?? 0).toFixed(2)}s`
                    : 'take required'}
                </Text>
              ))}
              <Button
                busy={exporting}
                label={exporting ? 'Exporting…' : 'Create finished video'}
                disabled={busy}
                onPress={() =>
                  void perform(async () => {
                    setPreview(null);
                    setExporting(true);
                    try {
                    const result = await api.export(id, includeExportText);
                    setProject(result);
                    analytics.capture(owner, { event: 'mobile_export_completed' });
                    const last = result.exports.at(-1)!;
                    setPreview(await api.uri(id, last.file));
                    } finally { if(alive.current)setExporting(false); }
                  })
                }
              />
              <Disclosure label="Video details" detail="Resolution and format"><Text style={styles.dim}>1080 × 1920 · 9:16 · 30 frames per second · MP4. These settings are fixed for this version.</Text></Disclosure>
              {exporting && <Text accessibilityLiveRegion="polite" style={styles.dim}>Preparing your video. Keep Lynxr open. You can cancel without losing your clips or previous videos.</Text>}
              {exporting && (
                <Button
                  secondary
                  label="Cancel export"
                  onPress={() => void api.cancel()}
                />
              )}
              <Disclosure label="Saved exports" detail={`${p.exports.filter(e=>e.status==='done').length} finished · previous versions retained`} initialOpen>
              <View style={styles.spread}>
              {[...p.exports].reverse().map((e) => (
                <View key={e.id} style={styles.card}>
                  <Text style={styles.body}>
                    Export {e.status} · {e.duration?.toFixed(2) ?? '?'}s ·{' '}
                    {e.width ?? '?'}×{e.height ?? '?'}
                  </Text>
                  {e.processingSeconds!==undefined&&<Text style={styles.dim}>Processing: {e.processingSeconds.toFixed(2)} seconds · excludes playback time</Text>}
                  {!!e.reason && <Text style={styles.dim}>{e.reason}</Text>}
                  {e.status === 'done' && (
                    <>
                      <Button
                        secondary
                        label="Play finished video"
                        disabled={busy}
                        onPress={() =>
                          void perform(async () => {
                            setPreview(await api.uri(id, e.file));
                            setPlaybackRequest(n => n + 1);
                          })
                        }
                      />
                      <Button label="Save or share video" disabled={busy}
                        onPress={() => { setPreview(null); setPublishing(e.id); }} />
                    </>
                  )}
                </View>
              ))}
              </View></Disclosure>
              {preview && !previewExport && <Preview key={preview} uri={preview} />}
            </>
          )}
          <Button
            secondary
            label="Check free storage"
            onPress={() =>
              void perform(async () => setFree(await api.freeBytes()))
            }
          />
          {free !== null && (
            <Text style={styles.dim}>
              {(free / 1024 / 1024).toFixed(0)} MB available. No automatic clip
              deletion. To free space, remove other device files; uninstalling
              Lynxr erases the projects saved on this iPhone. Save finished videos first.
            </Text>
          )}
        </>
      )}
    </Screen>
  );
}
