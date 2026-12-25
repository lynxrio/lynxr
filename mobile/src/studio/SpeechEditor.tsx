import {useState} from 'react';
import {Pressable,ScrollView,View} from 'react-native';
import {Text,Field,Button,styles,ToggleRow,useAppearance} from '../ui';
import {CreatorExtrasPanel} from './CreatorExtrasPanel';
import type {ShotDraft} from './editing';
import type {CaptionStyle} from './model';
import type {SpeechCue} from './speech';

const CAPTION_PRESETS:{id:CaptionStyle;label:string;accent:string}[]=[
  {id:'clean',label:'Clean',accent:'#FFFFFF'},
  {id:'highlight_yellow',label:'Yellow pop',accent:'#FFD83B'},
  {id:'highlight_pink',label:'Pink pop',accent:'#F0569B'},
  {id:'pill_dark',label:'Dark pill',accent:'#141412'},
  {id:'pill_white',label:'White pill',accent:'#FFFFFF'},
  {id:'bold_pop',label:'Bold cap',accent:'#FFD83B'},
];

/** All fields use the existing durable editor journal, including invalid partial times. */
export function SpeechEditor({draft,disabled,available,latest,transcribe,update}:{draft:ShotDraft;disabled:boolean;available:boolean;latest?:SpeechCue[];transcribe:()=>void;update:(patch:Partial<ShotDraft>)=>void}) {
  const [expanded,setExpanded]=useState(false);
  const {palette}=useAppearance();
  let cues:{start:number|string;end:number|string;text:string}[]=[];
  try{cues=JSON.parse(draft.speechCues??'[]');}catch{/* Preserved invalid draft stays visible through save errors. */}
  const change=(index:number,patch:Partial<(typeof cues)[number]>)=>update({speechCues:JSON.stringify(cues.map((cue,i)=>i===index?{...cue,...patch}:cue))});
  const activeStyle=draft.captionStyle??'clean';
  const polished=activeStyle==='pill_white'&&!!draft.autoZoom&&!!draft.voiceEnhance;
  const applyQuickPolish=()=>update({
    captionStyle:polished?'clean':'pill_white',
    autoZoom:!polished,
    voiceEnhance:!polished,
    ...(cues.length?{speechEnabled:!polished}:{}),
  });
  return <View style={styles.spread}>
    <Text style={styles.kicker}>Captions from your voice</Text>
    <Text style={styles.dim}>English, clips up to 60 seconds. Your clip never leaves this iPhone. Give the words a read, some can be wrong.</Text>
    <Button secondary label={cues.length?'Listen again':'Write captions from this take'} disabled={disabled||!available} onPress={transcribe}/>
    {!!latest?.length&&JSON.stringify(latest)!==draft.speechCues&&<Button secondary label="Use the newest captions" disabled={disabled} onPress={()=>update({speechCues:JSON.stringify(latest)})}/>}
    {!available&&<Text style={styles.dim}>Pick a take first. You can still type a caption yourself.</Text>}
    {available&&<>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{selected:polished,disabled}}
        disabled={disabled}
        onPress={applyQuickPolish}
        style={({pressed})=>({
          paddingHorizontal:16,
          paddingVertical:14,
          borderRadius:18,
          backgroundColor:polished?palette.accent:palette.surface2,
          borderWidth:1,
          borderColor:polished?palette.accent:palette.line,
          flexDirection:'row',
          alignItems:'center',
          justifyContent:'space-between',
          gap:12,
          opacity:disabled?0.5:pressed?0.78:1,
        })}
      >
        <View style={{flex:1,gap:2}}>
          <Text style={{fontSize:15,fontWeight:'700',color:polished?'#FFFFFF':palette.text}}>
            {polished?'Quick polish on':'One-tap quick polish'}
          </Text>
          <Text own style={{fontSize:12.5,color:polished?'rgba(255,255,255,0.88)':palette.muted}}>
            White pill captions + punch-in zoom + voice clarity
          </Text>
        </View>
        <Text own style={{fontSize:13,fontWeight:'800',color:polished?'#FFFFFF':palette.accent}}>
          {polished?'Reset':'Apply'}
        </Text>
      </Pressable>
      <Text style={styles.kicker}>Caption style</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingVertical:2}}>
        {CAPTION_PRESETS.map(preset=>{
          const selected=activeStyle===preset.id;
          return <Pressable
            key={preset.id}
            accessibilityRole="button"
            accessibilityState={{selected,disabled}}
            disabled={disabled}
            onPress={()=>update({captionStyle:preset.id})}
            style={{
              paddingHorizontal:12,
              paddingVertical:8,
              borderRadius:999,
              borderWidth:1,
              borderColor:selected?palette.fill:palette.line,
              backgroundColor:selected?palette.fill:palette.surface2,
              flexDirection:'row',
              alignItems:'center',
              gap:6,
              opacity:disabled?0.5:1,
            }}
          >
            <View style={{width:8,height:8,borderRadius:4,backgroundColor:preset.accent,borderWidth:preset.id==='clean'||preset.id==='pill_white'?1:0,borderColor:'#B8AFA2'}}/>
            <Text style={{fontSize:13,fontWeight:'700',color:selected?palette.onFill:palette.text}}>{preset.label}</Text>
          </Pressable>;
        })}
      </ScrollView>
      <ToggleRow label="Dynamic punch-in zoom" disabled={disabled} value={!!draft.autoZoom} onValueChange={autoZoom=>update({autoZoom})}/>
      <Text style={styles.dim}>Gentle rhythmic 1.0×–1.09× zoom cuts on export to keep pacing lively.</Text>
      <ToggleRow label="Voice clarity boost" disabled={disabled} value={!!draft.voiceEnhance} onValueChange={voiceEnhance=>update({voiceEnhance})}/>
      <Text style={styles.dim}>On-device rumble filter, gentle presence boost, and safe peak limiting.</Text>
      <CreatorExtrasPanel disabled={disabled}/>
    </>}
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
