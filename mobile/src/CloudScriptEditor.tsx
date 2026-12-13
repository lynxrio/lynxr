import {RecordScriptButton} from './studio/RecordScriptButton';
import { useState } from 'react';
import { View } from 'react-native';
import type { ScriptEdit } from '../../shared/product';
import { scriptEditPatch } from './script-edit';
import { useCloudDocument } from './use-cloud-document';
import { Button, ErrorText, Field, LoadingCard, styles, Text } from './ui';

export function CloudScriptEditor({owner,id,onSaved,onClose}:{owner:string;id:string;onSaved:()=>Promise<void>;onClose:()=>void}) {
  const cloud=useCloudDocument(owner);
  const [draft,setDraft]=useState<ScriptEdit|null>(null);
  const [saved,setSaved]=useState(false);
  const [expected,setExpected]=useState<string|null>(null);
  const [changed,setChanged]=useState<Set<keyof ScriptEdit>>(()=>new Set());
  const job=cloud.row?.data.adaptations?.find(a=>a.id===id);
  const original=job?.adaptation;
  const values:ScriptEdit=draft??{hook:original?.hook??'',cta:original?.cta??'',caption:original?.caption??'',
    beats:original?.beats?.map(b=>({say:b.say??'',do:b.do??'',show:b.show??''}))??[]};
  function change(field:'hook'|'cta'|'caption',value:string){if(draft===null)setExpected(cloud.row?.updated_at??null);setSaved(false);setChanged(old=>new Set(old).add(field));setDraft({...values,[field]:value});}
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.h2}>Edit cloud script</Text>
    <Text style={styles.dim}>These words sync with your web library. Existing recording projects keep their original script snapshot and media.</Text>
    <ErrorText message={cloud.error}/>
    {cloud.loading ? <LoadingCard label="Loading the latest cloud script…"/>
      : !job||!original ? <Text style={styles.dim}>This cloud script is no longer available. Your local recording projects remain on this device.</Text>
      : <>
        {(['hook','cta','caption'] as const).map(field=><View key={field} style={styles.spread}>
          <Text style={styles.kicker}>{field}</Text>
          <Field accessibilityLabel={'Cloud script '+field} value={values[field]} multiline maxLength={20000}
            editable={!cloud.busy} onChangeText={v=>change(field,v)}/>
        </View>)}
        {(values.beats??[]).map((beat,index)=><View key={index} style={styles.spread}>
          <Text style={styles.kicker}>Beat {index+1}{original.beats?.[index]?.t?' · '+original.beats[index].t:''}</Text>
          {(['say','do','show'] as const).map(field=><Field key={field} accessibilityLabel={'Cloud beat '+(index+1)+' '+field}
            value={beat[field]} placeholder={field} multiline maxLength={20000} editable={!cloud.busy} onChangeText={v=>{
              if(draft===null)setExpected(cloud.row?.updated_at??null);setSaved(false);setChanged(old=>new Set(old).add('beats'));setDraft({...values,beats:values.beats!.map((b,i)=>i===index?{...b,[field]:v}:b)});
            }}/>)}
        </View>)}
        <Button busy={cloud.busy} label={cloud.busy?'Saving cloud script…':'Save cloud script'} disabled={cloud.busy||draft===null||!!cloud.error}
          onPress={()=>void cloud.save({kind:'script',id,adaptation:scriptEditPatch(values,changed)},expected).then(async ok=>{if(ok){setDraft(null);setChanged(new Set());setSaved(true);await onSaved();}})}/>
        {saved&&<Text accessibilityLiveRegion="polite" style={styles.dim}>Cloud script saved. Existing local recording projects were not changed.</Text>}
      </>}
    {job&&<RecordScriptButton job={job} title={job.title||'Cloud script'} compact disabled={cloud.busy||draft!==null}/>}
    {draft!==null&&<Text style={styles.dim}>Save or discard your cloud draft before recording. Existing recording projects keep their saved script snapshot.</Text>}
    {draft!==null&&<Button secondary compact label="Discard script draft and load latest" disabled={cloud.busy} onPress={()=>{setDraft(null);setChanged(new Set());setSaved(false);void cloud.reload();}}/>}
    <Button secondary compact label="Reload latest cloud script" disabled={cloud.busy} onPress={()=>void cloud.reload()}/>
    <Button secondary compact label="Close cloud editor" disabled={cloud.busy} onPress={onClose}/>
  </View>;
}
