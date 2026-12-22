import {View} from 'react-native';
import {Button,Text,styles} from '../ui';
import type {Project} from './model';
export function AIReview({project,busy,analyzing,cancel,analyze,decide,preview}:{project:Project;busy:boolean;analyzing:boolean;cancel:()=>void;analyze:()=>void;decide:(id:string,decision:'accepted'|'rejected'|'undone')=>void;preview:()=>void}){
 const plan=project.editPlan;
 return <View style={styles.card}>
  <Text style={styles.h2}>AI edit review</Text>
  <Text style={styles.dim}>On-device transcription, signal measurements and reversible editing suggestions. Original footage stays on this iPhone.</Text>
  <Button label={busy?'Working…':plan?'Refresh editing suggestions':'Analyze footage and suggest edits'} disabled={busy||!project.takes.some(t=>t.state==='ready')} onPress={analyze}/>
  {analyzing&&<Button secondary label="Cancel analysis · keep completed work" onPress={cancel}/>}
  {plan&&<>
   <Text style={styles.dim}>Last analysis: {plan.processingSeconds.toFixed(1)}s · external inference $0.00 · {plan.suggestions.filter(s=>s.state==='accepted').length} accepted. Device energy and hardware cost are not measured.</Text>
   {plan.limitations.map((line,i)=><Text key={i} style={styles.dim}>{line}</Text>)}
   {!plan.suggestions.length&&<Text>No safe suggestions from the available evidence. Manual editing remains available.</Text>}
   {plan.suggestions.map(s=><View key={s.id} style={{gap:8,borderTopWidth:1,borderColor:'#DEDAD5',paddingTop:12}}>
    <Text style={styles.h2}>{s.title}</Text><Text style={styles.dim}>{project.shots.find(x=>x.id===s.shotId)?.label} · {s.state}</Text><Text style={styles.dim}>{s.reason}</Text>
    {s.state==='accepted'?<Button secondary label={`Undo: ${s.title}`} disabled={busy} onPress={()=>decide(s.id,'undone')}/>:<View style={{gap:6}}><Button secondary label={`Accept: ${s.title}`} disabled={busy} onPress={()=>decide(s.id,'accepted')}/>{s.state!=='rejected'&&<Button secondary label={`Reject: ${s.title}`} disabled={busy} onPress={()=>decide(s.id,'rejected')}/>}</View>}
   </View>)}
   {project.editPlanHistory?.flatMap(old=>old.suggestions.filter(s=>s.state==='accepted').map(s=><View key={old.id+s.id} style={{gap:6}}><Text>Earlier accepted edit · {s.title}</Text><Button secondary label={`Undo earlier: ${s.title}`} disabled={busy} onPress={()=>decide(s.id,'undone')}/></View>))}
   <Button label="Render editable MP4 preview" disabled={busy||project.shots.some(s=>!s.selectedTakeId)} onPress={preview}/>
   <Text style={styles.dim}>The rendered preview includes accepted edits and enabled text. Review the full picture, captions and audio. Undo any recommendation and render again; earlier exports are retained.</Text>
  </>}
 </View>;
}
