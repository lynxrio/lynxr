import {useState} from 'react';
import {Switch,View} from 'react-native';
import {Text,Field,Button,styles} from '../ui';
import type {ShotDraft} from './editing';
import type {SpeechCue} from './speech';
/** All fields use the existing durable editor journal, including invalid partial times. */
export function SpeechEditor({draft,disabled,available,latest,transcribe,update}:{draft:ShotDraft;disabled:boolean;available:boolean;latest?:SpeechCue[];transcribe:()=>void;update:(patch:Partial<ShotDraft>)=>void}) {
  const [expanded,setExpanded]=useState(false);
  let cues:{start:number|string;end:number|string;text:string}[]=[];
  try{cues=JSON.parse(draft.speechCues??'[]');}catch{/* Preserved invalid draft stays visible through save errors. */}
  const change=(index:number,patch:Partial<(typeof cues)[number]>)=>update({speechCues:JSON.stringify(cues.map((cue,i)=>i===index?{...cue,...patch}:cue))});
  return <View style={styles.card}>
    <Text style={styles.kicker}>Speech-timed captions</Text>
    <Text style={styles.dim}>English · on-device · clips up to 60 seconds. Review the machine transcript and timing. Your clip stays on this device.</Text>
    <Button secondary label={cues.length?'Transcribe again on device':'Transcribe selected take'} disabled={disabled||!available} onPress={transcribe}/>
    {!!latest?.length&&JSON.stringify(latest)!==draft.speechCues&&<Button secondary label="Use latest transcript in draft" disabled={disabled} onPress={()=>update({speechCues:JSON.stringify(latest)})}/>}
    {!available&&<Text style={styles.dim}>Select a playable take first. Manual captions remain available.</Text>}
    {!!cues.length&&<>
      <Text>Render speech-timed captions</Text><Switch accessibilityLabel="Render speech-timed captions" disabled={disabled} value={!!draft.speechEnabled} onValueChange={speechEnabled=>update({speechEnabled})}/>
      <Text>Remove suggested speech gaps</Text><Switch accessibilityLabel="Remove suggested speech gaps" disabled={disabled} value={!!draft.removePauses} onValueChange={removePauses=>update({removePauses})}/>
      <Text style={styles.dim}>Gap cuts keep 0.15 seconds around recognized speech. Review the finished export: recognition gaps can include intentional pauses or missed words. Disable to keep every pause.</Text>
      {cues.length>1&&<Button secondary label={expanded?'Show first caption only':`Review all ${cues.length} captions`} disabled={disabled} onPress={()=>setExpanded(v=>!v)}/>}
      {(expanded?cues:cues.slice(0,1)).map((cue,i)=><View key={i} style={styles.card}>
        <Text style={styles.dim}>Caption {i+1} · seconds in the original take</Text>
        <Field accessibilityLabel={`Caption ${i+1} start`} editable={!disabled} keyboardType="decimal-pad" value={String(cue.start)} onChangeText={start=>change(i,{start})}/>
        <Field accessibilityLabel={`Caption ${i+1} end`} editable={!disabled} keyboardType="decimal-pad" value={String(cue.end)} onChangeText={end=>change(i,{end})}/>
        <Field accessibilityLabel={`Caption ${i+1} text`} editable={!disabled} multiline maxLength={280} value={cue.text} onChangeText={text=>change(i,{text})}/>
      </View>)}
      <Text style={styles.dim}>Caption changes and these preferences are saved in your local editing draft. Apply them with Save shot edits before exporting.</Text>
    </>}
  </View>;
}
