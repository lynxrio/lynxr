import {useState} from 'react';
import {View} from 'react-native';
import {Text,Field,Button,styles,ToggleRow} from '../ui';
import type {ShotDraft} from './editing';
import type {SpeechCue} from './speech';
/** All fields use the existing durable editor journal, including invalid partial times. */
export function SpeechEditor({draft,disabled,available,latest,transcribe,update}:{draft:ShotDraft;disabled:boolean;available:boolean;latest?:SpeechCue[];transcribe:()=>void;update:(patch:Partial<ShotDraft>)=>void}) {
  const [expanded,setExpanded]=useState(false);
  let cues:{start:number|string;end:number|string;text:string}[]=[];
  try{cues=JSON.parse(draft.speechCues??'[]');}catch{/* Preserved invalid draft stays visible through save errors. */}
  const change=(index:number,patch:Partial<(typeof cues)[number]>)=>update({speechCues:JSON.stringify(cues.map((cue,i)=>i===index?{...cue,...patch}:cue))});
  return <View style={styles.spread}>
    <Text style={styles.kicker}>Captions from your voice</Text>
    <Text style={styles.dim}>English, clips up to 60 seconds. Your clip never leaves this iPhone. Give the words a read, some can be wrong.</Text>
    <Button secondary label={cues.length?'Listen again':'Write captions from this take'} disabled={disabled||!available} onPress={transcribe}/>
    {!!latest?.length&&JSON.stringify(latest)!==draft.speechCues&&<Button secondary label="Use the newest captions" disabled={disabled} onPress={()=>update({speechCues:JSON.stringify(latest)})}/>}
    {!available&&<Text style={styles.dim}>Pick a take first. You can still type a caption yourself.</Text>}
    {!!cues.length&&<>
      <ToggleRow label="Show captions" disabled={disabled} value={!!draft.speechEnabled} onValueChange={speechEnabled=>update({speechEnabled})}/>
      <ToggleRow label="Cut the pauses" disabled={disabled} value={!!draft.removePauses} onValueChange={removePauses=>update({removePauses})}/>
      <Text style={styles.dim}>Cuts the silence between your words. Turn it off if a pause was on purpose.</Text>
      {cues.length>1&&<Button secondary label={expanded?'Show fewer':`Show all ${cues.length} captions`} disabled={disabled} onPress={()=>setExpanded(v=>!v)}/>}
      {(expanded?cues:cues.slice(0,1)).map((cue,i)=><View key={i} style={styles.spread}>
        <Text style={styles.dim}>Caption {i+1}, start and end in seconds</Text>
        <View style={{flexDirection:'row',gap:8}}><Field style={{flex:1}} accessibilityLabel={`Caption ${i+1} start`} editable={!disabled} keyboardType="decimal-pad" value={String(cue.start)} onChangeText={start=>change(i,{start})}/>
        <Field style={{flex:1}} accessibilityLabel={`Caption ${i+1} end`} editable={!disabled} keyboardType="decimal-pad" value={String(cue.end)} onChangeText={end=>change(i,{end})}/></View>
        <Field accessibilityLabel={`Caption ${i+1} text`} editable={!disabled} multiline maxLength={280} value={cue.text} onChangeText={text=>change(i,{text})}/>
      </View>)}
      <Text style={styles.dim}>Tap save changes when you’re happy with them.</Text>
    </>}
  </View>;
}
