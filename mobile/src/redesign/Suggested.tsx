import type {ReactElement} from 'react';
import {Pressable,View} from 'react-native';
import {useRouter} from 'expo-router';
import {entries,scriptTitle,type CreatorData} from '../contracts';
import type {homeModel} from '../home-model';
import {scriptDisplay} from '../script-display';
import {canRecordScript} from '../../../shared/product';
import {RecordScriptButton} from '../studio/RecordScriptButton';
import {selected,type Project} from '../studio/model';
import {Emerge} from './Arrive';
import {openPage} from './pages';
import {Icon,NavigationRow,Text,color,styles} from '../ui';
type Reference=ReturnType<typeof homeModel>['sources'][number];
/** What to do next, nearest to finished first: a video in progress, scripts ready to film, then saved videos to make your own. Four at most. */
export function Suggested({data,projects,sources,pending,open}:{data:CreatorData;projects:Project[];sources:Reference[];pending:number;open:(r:Reference)=>void}){
 const router=useRouter(),jobs=entries(data),used=new Set(projects.map(p=>p.script.id)),scripted=new Set(jobs.map(j=>j.libraryId));
 const going=projects.find(p=>!p.exports.some(e=>e.status==='done')),rows:ReactElement[]=[];
 if(going){const ready=going.shots.filter(s=>selected(going,s)).length;rows.push(<NavigationRow key={going.id} own label={going.script.title} detail={ready===going.shots.length?'Filmed, ready to edit':`${ready} of ${going.shots.length} filmed`} icon="video" onPress={()=>router.push({pathname:'/studio/[project]',params:{project:going.id}})}/>);}
 for(const job of jobs.filter(j=>canRecordScript(j)&&!used.has(j.id)).slice(0,2)){const {title}=scriptDisplay(job,scriptTitle(job,data));rows.push(<View key={job.id} style={{flexDirection:'row',alignItems:'center',gap:14,minHeight:64,borderBottomWidth:1,borderBottomColor:color.edge}}>
  <Pressable accessibilityRole="button" accessibilityLabel={`Read ${title}`} onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:job.id}})} style={({pressed})=>({flex:1,flexDirection:'row',alignItems:'center',gap:14,paddingVertical:12,opacity:pressed?0.55:1})}><Icon name="text.quote" fallback="“" size={21}/><View style={{flex:1,gap:2}}><Text own numberOfLines={2} style={[styles.body,{fontWeight:'500'}]}>{title}</Text><Text style={styles.dim}>Script ready</Text></View></Pressable>
  <RecordScriptButton job={job} title={title} compact/>
 </View>);}
 for(const s of sources.filter(s=>!scripted.has(s.id)).slice(0,4-rows.length))rows.push(<NavigationRow key={s.id} own label={s.title} detail="Saved. Make it yours." icon="play.rectangle" onPress={()=>open(s)}/>);
 // The paste box above is the next step when there is nothing to suggest.
 if(!rows.length&&!pending)return null;
 return <View>
  <Emerge><Text accessibilityRole="header" style={styles.h2}>Suggested</Text></Emerge>
  {pending>0&&<Emerge><NavigationRow label={`Writing ${pending} ${pending===1?'script':'scripts'}`} detail="We’ll have it here soon" icon="hourglass" onPress={()=>openPage(router,'library','scripts')}/></Emerge>}
  {rows.map(row=><Emerge key={row.key}>{row}</Emerge>)}
 </View>;
}
