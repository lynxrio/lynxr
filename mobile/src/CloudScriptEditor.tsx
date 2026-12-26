import {RecordScriptButton} from './studio/RecordScriptButton';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ScriptEdit } from '../../shared/product';
import { scriptEditPatch } from './script-edit';
import { useCloudDocument } from './use-cloud-document';
import { Button, ErrorText, Field, LoadingCard, styles, Text } from './ui';

export function CloudScriptEditor({owner,id,onSaved,onClose,onDirty}:{/** Whether there is something typed that isn’t saved. */onDirty:(on:boolean)=>void;owner:string;id:string;onSaved:()=>Promise<void>;onClose:()=>void}) {
  const cloud=useCloudDocument(owner);
  const [draft,setDraft]=useState<ScriptEdit|null>(null);
  const [saved,setSaved]=useState(false);
  const [expected,setExpected]=useState<string|null>(null);
  const [changed,setChanged]=useState<Set<keyof ScriptEdit>>(()=>new Set());
  useEffect(()=>{onDirty(draft!==null);return()=>onDirty(false);},[draft!==null]);
  // Theirs is kept, and goes on top of the newest version.
  const latest=()=>void cloud.reload().then(row=>{if(row)setExpected(row.updated_at??null);});
  const job=cloud.row?.data.adaptations?.find(a=>a.id===id);
  const original=job?.adaptation;
  const values:ScriptEdit=draft??{hook:original?.hook??'',cta:original?.cta??'',caption:original?.caption??'',
    beats:original?.beats?.map(b=>({say:b.say??'',do:b.do??'',show:b.show??''}))??[]};
  function change(field:'hook'|'cta'|'caption',value:string){if(draft===null)setExpected(cloud.row?.updated_at??null);setSaved(false);setChanged(old=>new Set(old).add(field));setDraft({...values,[field]:value});}
  const names={hook:'Hook',cta:'Call to action',caption:'Caption',say:'Say',do:'Do',show:'On screen'};
  return <View style={{gap:20}}>
    <View style={{gap:6}}><Text accessibilityRole="header" style={styles.h2}>Edit the words</Text>
      <Text style={styles.dim}>Changes show up on lynxr.io too. Anything you’ve already started filming keeps its old words.</Text></View>
    <ErrorText message={cloud.error}/>
    {cloud.loading ? <LoadingCard label="Getting the latest version"/>
      : !cloud.row ? null : !job||!original ? <Text style={styles.dim}>This script is gone. Anything you filmed for it is still on this iPhone.</Text>
      : <>
        {(['hook','cta','caption'] as const).map(field=><View key={field} style={styles.spread}>
          <Text style={styles.kicker}>{names[field]}</Text>
          <Field accessibilityLabel={'Script '+names[field]} value={values[field]} multiline maxLength={20000}
            editable={!cloud.busy} onChangeText={v=>change(field,v)}/>
        </View>)}
        {(values.beats??[]).map((beat,index)=><View key={index} style={styles.spread}>
          <Text style={[styles.body,{fontWeight:'600'}]}>Beat {index+1}{original.beats?.[index]?.t?' · '+original.beats[index].t:''}</Text>
          {(['say','do','show'] as const).map(field=><View key={field} style={{gap:6}}><Text style={styles.kicker}>{names[field]}</Text><Field accessibilityLabel={'Beat '+(index+1)+' '+names[field]}
            value={beat[field]} multiline maxLength={20000} editable={!cloud.busy} onChangeText={v=>{
              if(draft===null)setExpected(cloud.row?.updated_at??null);setSaved(false);setChanged(old=>new Set(old).add('beats'));setDraft({...values,beats:values.beats!.map((b,i)=>i===index?{...b,[field]:v}:b)});
            }}/></View>)}
        </View>)}
        <Button busy={cloud.busy} label={cloud.busy?'Saving':'Save script'} disabled={cloud.busy||draft===null||!!cloud.error}
          onPress={()=>void cloud.save({kind:'script',id,adaptation:scriptEditPatch(values,changed)},expected).then(async ok=>{if(ok){setDraft(null);setChanged(new Set());setSaved(true);await onSaved();}})}/>
        {saved&&<Text accessibilityLiveRegion="polite" style={styles.dim}>Saved.</Text>}
      </>}
    {job&&saved&&draft===null&&<RecordScriptButton job={job} title={job.title||'this script'} compact disabled={cloud.busy}/>}
    {!!cloud.error&&<Text style={styles.dim}>{draft!==null?'What you typed is still here. Load the latest version, then save again.':'Try again in a moment.'}</Text>}
    {draft!==null&&<Button quiet compact label="Throw away my changes" disabled={cloud.busy} onPress={()=>{setDraft(null);setChanged(new Set());setSaved(false);void cloud.reload();}}/>}
    {!!cloud.error&&<Button secondary compact label={draft!==null?'Load the latest version':'Try again'} disabled={cloud.busy} onPress={latest}/>}
    <Button quiet compact label={draft!==null?'Close without saving':'Close'} disabled={cloud.busy} onPress={onClose}/>
  </View>;
}
