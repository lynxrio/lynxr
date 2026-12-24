import {View} from 'react-native';
import {Button,Disclosure,Text,color,styles} from '../ui';
import type {Project} from './model';
import type {EditSuggestion} from './recommendations';
const plain:Record<EditSuggestion['kind'],[string,string]>={
 captions:['Add captions','From what we heard you say. Give them a read first.'],
 silence:['Cut a quiet pause','It sounded silent. Very soft speech can fool it, so listen after.'],
 filler:['Cut an “um”','Listen after to make sure it still flows.'],
 take:['Try a cleaner take','The sound is less distorted in another take. You decide if it’s better.'],
 punch:['Zoom in a little','A small crop. Check your head and hands still fit.'],
 autozoom:['Dynamic punch-in zoom','Gentle rhythmic zoom cuts on export. Check your framing.'],
 framing:['Show the whole wide shot','Keeps the sides instead of cropping them.'],
 position:['Move the captions off your face','Based on where your face was. Check the whole clip.'],
 normalization:['Make your voice louder','Turns this clip up without distorting it.'],
 noise:['Quiet the background','Softens low noise. Check no quiet words got lost.'],
 transition:['Fade in from black','A very short fade instead of a straight cut.'],
 broll:['Room for extra footage','Leaves you a note. You film or add the clip yourself.'],
};
const time=(s:EditSuggestion)=>s.title.match(/\d+\.\d+(?:–\d+\.\d+)?s/)?.[0];
export function AIReview({project,busy,analyzing,cancel,analyze,decide,preview}:{project:Project;busy:boolean;analyzing:boolean;cancel:()=>void;analyze:()=>void;decide:(id:string,decision:'accepted'|'rejected'|'undone')=>void;preview:()=>void}){
 const plan=project.editPlan;
 return <Disclosure label="Edit ideas" detail={plan?`${plan.suggestions.filter(s=>s.state==='accepted').length} of ${plan.suggestions.length} used`:'Suggestions from your own footage'}><View style={{gap:14}}>
  <Text style={styles.dim}>We look through your clips on this iPhone and suggest small fixes. Nothing changes until you say so.</Text>
  <Button secondary busy={analyzing} label={analyzing?'Looking through your clips':plan?'Look again':'Find edit ideas'} disabled={busy||!project.takes.some(t=>t.state==='ready')} onPress={analyze}/>
  {analyzing&&<Button quiet label="Stop looking" onPress={cancel}/>}
  {plan&&<>
   {!plan.suggestions.length&&<Text style={styles.body}>No ideas this time. It’s good as is.</Text>}
   {plan.suggestions.map(s=>{const [title,detail]=plain[s.kind],at=time(s),shot=project.shots.findIndex(x=>x.id===s.shotId)+1;return <View key={s.id} style={{gap:8,borderTopWidth:1,borderColor:color.edge,paddingTop:14}}>
    <Text style={[styles.body,{fontWeight:'600'}]}>{title}</Text>
    <Text style={styles.dim}>Clip {shot}{at?` at ${at}`:''}. {detail}</Text>
    <View style={{flexDirection:'row',gap:8}}>
     {s.state==='accepted'?<Button secondary compact label="Undo" accessibilityLabel={`Undo: ${title}, clip ${shot}`} disabled={busy} onPress={()=>decide(s.id,'undone')}/>
      :<><Button secondary compact label="Do it" accessibilityLabel={`Do it: ${title}, clip ${shot}`} disabled={busy} onPress={()=>decide(s.id,'accepted')}/>{s.state!=='rejected'&&<Button quiet compact label="No thanks" accessibilityLabel={`No thanks: ${title}, clip ${shot}`} disabled={busy} onPress={()=>decide(s.id,'rejected')}/>}</>}
    </View>
   </View>;})}
   {project.editPlanHistory?.flatMap(old=>old.suggestions.filter(s=>s.state==='accepted').map(s=><View key={old.id+s.id} style={[styles.bar,{borderTopWidth:1,borderColor:color.edge,paddingTop:14}]}><Text style={[styles.body,{flex:1}]}>{plain[s.kind][0]}</Text><Button secondary compact label="Undo" accessibilityLabel={`Undo: ${plain[s.kind][0]}`} disabled={busy} onPress={()=>decide(s.id,'undone')}/></View>))}
   <Button secondary label="Watch it with these edits" disabled={busy||project.shots.some(s=>!s.selectedTakeId)} onPress={preview}/>
   <Text style={styles.dim}>We can only hear English, and we can’t tell which take feels better. That part is yours.</Text>
  </>}
 </View></Disclosure>;
}
