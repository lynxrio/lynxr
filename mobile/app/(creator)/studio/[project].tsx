import { analytics } from '../../../src/analytics';
import { Text, Field as TextInput } from '../../../src/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Platform, Pressable, Switch, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { PublishSheet } from '../../../src/PublishSheet';
import { useSession } from '../../../src/auth';
import { editShot, move, selected, trim } from '../../../src/studio/model';
import type { Project, Shot } from '../../../src/studio/model';
import { studioService } from '../../../src/studio/service';
import { Recorder } from '../../../src/studio/Recorder';
import { Preview } from '../../../src/studio/Preview';
import { scriptDisplay } from '../../../src/script-display';
import { Back, Button, color, ErrorText, LoadingCard, Screen, styles } from '../../../src/ui';

export default function Studio() {
  const { project: id } = useLocalSearchParams<{ project: string }>();
  const owner = useSession()!.user.id;
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [p, setProject] = useState<Project | null>(null);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<'shots' | 'edit' | 'export'>('shots');
  const hasProject = p !== null;
  useEffect(() => {
    if (hasProject) analytics.capture(owner, { event: 'mobile_studio_stage_viewed', stage: mode });
  }, [owner, mode, hasProject]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting,setExporting]=useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const [draft, setDraft] = useState({
    spoken: '',
    visual: '',
    onScreen: '',
    target: '',
    caption: '',
    captionEnabled: false,
    start: '0',
    end: '',
  });
  const shot = p?.shots[index];
  const take = p && shot ? selected(p, shot) : undefined;
  const load = useCallback(async () => {
    const data = await api.load(id);
    if (alive.current) setProject(data);
  }, [api, id]);
  useEffect(() => {
    alive.current = true;
    void load().catch((e) => setError(e.message));
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') void api.cancel();
      else void load().catch((e) => setError(e.message));
    });
    return () => {
      alive.current = false;
      sub.remove();
      void api.cancel();
    };
  }, [api, load]);
  useEffect(() => {
    if (!shot) return;
    setDraft({
      spoken: shot.spoken ?? '',
      visual: shot.visual ?? '',
      onScreen: shot.onScreen ?? '',
      target: shot.targetSeconds?.toString() ?? '',
      caption: shot.caption,
      captionEnabled: shot.captionEnabled,
      start: shot.trimStart.toString(),
      end: shot.trimEnd?.toString() ?? take?.duration?.toString() ?? '',
    });
  }, [shot, take]);
  async function perform(run: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : 'Couldn’t complete the studio operation.',
        );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function save(next: Project) {
    // Viewing a project must not churn its revision or overwrite a recording manifest.
    if (p && JSON.stringify(next) === JSON.stringify(p)) return p;
    const saved = await api.save(next);
    if (alive.current) setProject(saved);
    return saved;
  }
  async function saveDraft() {
    if (!p || !shot) throw new Error('Project is not open.');
    const target = draft.target.trim() ? Number(draft.target) : null;
    if (
      target !== null &&
      (!Number.isFinite(target) || target <= 0 || target > 180)
    )
      throw new Error(
        'Target duration must be blank or between 0 and 180 seconds.',
      );
    let next = editShot(p, shot.id, {
      spoken: draft.spoken === '' && shot.spoken === null ? null : draft.spoken,
      visual: draft.visual === '' && shot.visual === null ? null : draft.visual,
      onScreen:
        draft.onScreen === '' && shot.onScreen === null ? null : draft.onScreen,
      targetSeconds: target,
      caption: draft.caption,
      captionEnabled: draft.captionEnabled,
    });
    if (take)
      next = trim(next, shot.id, Number(draft.start), Number(draft.end));
    return save(next);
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
    <Screen footer={p && shot ? <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.edge }}>
      <Text accessibilityLiveRegion="polite" style={[styles.dim, { textAlign: 'center', fontSize: 12 }]}>{p.shots.filter(s => selected(p, s)).length} of {p.shots.length} shots ready · originals retained</Text>
      {mode === 'shots' && p.shots.every(s => selected(p, s)) && <Button label="Continue to edit" disabled={busy} onPress={() => void perform(async () => { await saveDraft(); setMode('edit'); setPreview(null); })} />}
      {mode === 'edit' && <Button label="Review export" disabled={busy} onPress={() => void perform(async () => { await saveDraft(); setMode('export'); setPreview(null); })} />}
      <Button label="Record with prompter" testID="record-shot" secondary={mode !== 'shots' || p.shots.every(s => selected(p, s))}
        disabled={busy || Platform.OS !== 'ios'} onPress={() => void perform(openCamera)} />
    </View> : undefined}>
      {publishing && p && <PublishSheet key={`${owner}:${publishing}`} project={p} exportID={publishing} owner={owner} close={() => setPublishing(null)} />}
      <Stack.Screen options={{ statusBarStyle: 'light', orientation: 'default' }} />
      <Back
        label="Back to projects"
        disabled={busy}
        onPress={() => {
          if (busy) return;
          void perform(async () => {
            if (p) await saveDraft();
            router.replace('/projects');
          });
        }}
      />
      <Text style={styles.kicker}>Creator Studio</Text>
      <Text style={styles.h1}>{p ? scriptDisplay(p.script.snapshot, p.script.title).title : 'Opening your project…'}</Text>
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
                    await saveDraft();
                    setMode(m);
                    setPreview(null);
                  })
                }
              ><Text style={{ fontSize: 14, fontWeight: '600', color: mode === m ? color.onFill : color.dim }}>{m === 'shots' ? 'shots' : m === 'edit' ? 'edit clips' : 'export'}</Text></Pressable>
            ))}
          </View>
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
                    accessibilityLabel="Spoken words"
                    multiline
                    style={styles.input}
                    value={draft.spoken}
                    onChangeText={(v) => setDraft({ ...draft, spoken: v })}
                    placeholder="Add your spoken words"
                  />
                  <Text style={styles.kicker}>Filming notes</Text>
                  <TextInput
                    accessibilityLabel="Filming directions"
                    multiline
                    style={styles.input}
                    value={draft.visual}
                    onChangeText={(v) => setDraft({ ...draft, visual: v })}
                    placeholder="What should happen in this shot?"
                  />
                  <Text style={styles.kicker}>On-screen text</Text>
                  <TextInput
                    accessibilityLabel="On-screen text"
                    multiline
                    style={styles.input}
                    value={draft.onScreen}
                    onChangeText={(v) => setDraft({ ...draft, onScreen: v })}
                  />
                  <TextInput
                    accessibilityLabel="Target seconds"
                    style={[styles.input, styles.mono]}
                    keyboardType="decimal-pad"
                    value={draft.target}
                    onChangeText={(v) => setDraft({ ...draft, target: v })}
                    placeholder="Target length in seconds (optional)"
                  />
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
                </View>
              ) : (
                <View style={styles.card}>
                  <Text style={styles.dim}>
                    Trim the selected take in seconds. Output is center-cropped
                    to 9:16. Preview shows the source clip; exported playback
                    reflects trims and order.
                  </Text>
                  <TextInput
                    accessibilityLabel="Trim start seconds"
                    style={[styles.input, styles.mono]}
                    keyboardType="decimal-pad"
                    value={draft.start}
                    onChangeText={(v) => setDraft({ ...draft, start: v })}
                  />
                  <TextInput
                    accessibilityLabel="Trim end seconds"
                    style={[styles.input, styles.mono]}
                    keyboardType="decimal-pad"
                    value={draft.end}
                    onChangeText={(v) => setDraft({ ...draft, end: v })}
                  />
                  <Text style={styles.kicker}>
                    Manual whole-shot caption (not speech aligned)
                  </Text>
                  <TextInput
                    accessibilityLabel="Manual caption"
                    multiline
                    maxLength={280}
                    style={styles.input}
                    value={draft.caption}
                    onChangeText={(v) => setDraft({ ...draft, caption: v })}
                  />
                  <Switch
                    accessibilityLabel="Include manual caption"
                    value={draft.captionEnabled}
                    onValueChange={(v) =>
                      setDraft({ ...draft, captionEnabled: v })
                    }
                  />
                  <View style={styles.bar}>
                    <Button
                      secondary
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
              <Text style={styles.dim}>Changes save when switching shots, stages or returning to projects. Save before leaving the app.</Text>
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
                      {t.kind === 'synthetic_fixture' ? 'Example media' : 'Recorded video'} ·{' '}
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
                            await save({
                              ...p,
                              takes: p.takes.map((x) =>
                                x.id === t.id ? { ...x, state: 'ready' } : x,
                              ),
                            });
                          })
                        }
                      />
                    )}
                  </View>
                ))}
              {preview && (
                <Preview key={preview} uri={preview} start={shot.trimStart} />
              )}
            </>
          )}
          {mode === 'export' && (
            <>
              <Text style={styles.h2}>Assemble MP4</Text>
              <Text style={styles.dim}>
                Each shot needs a playable selected take with audio. Manual
                captions span each trimmed clip; correct them before exporting.
                No automatic transcription, alignment or dead-air removal.
              </Text>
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
                label={exporting ? 'Exporting…' : 'Export playable MP4'}
                disabled={busy}
                onPress={() =>
                  void perform(async () => {
                    setPreview(null);
                    setExporting(true);
                    try {
                    const result = await api.export(id);
                    setProject(result);
                    analytics.capture(owner, { event: 'mobile_export_completed' });
                    const last = result.exports.at(-1)!;
                    setPreview(await api.uri(id, last.file));
                    } finally { if(alive.current)setExporting(false); }
                  })
                }
              />
              {exporting && (
                <Button
                  secondary
                  label="Cancel export"
                  onPress={() => void api.cancel()}
                />
              )}
              {[...p.exports].reverse().map((e) => (
                <View key={e.id} style={styles.card}>
                  <Text style={styles.body}>
                    Export {e.status} · {e.duration?.toFixed(2) ?? '?'}s ·{' '}
                    {e.width ?? '?'}×{e.height ?? '?'}
                  </Text>
                  {!!e.reason && <Text style={styles.dim}>{e.reason}</Text>}
                  {e.status === 'done' && (
                    <>
                      <Button
                        secondary
                        label="Play finished MP4"
                        disabled={busy}
                        onPress={() =>
                          void perform(async () =>
                            setPreview(await api.uri(id, e.file)),
                          )
                        }
                      />
                      <Button label="Share finished video" disabled={busy}
                        onPress={() => { setPreview(null); setPublishing(e.id); }} />
                    </>
                  )}
                </View>
              ))}
              {preview && <Preview key={preview} uri={preview} />}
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
