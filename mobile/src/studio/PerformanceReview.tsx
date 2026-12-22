import {useState} from 'react';import {View} from 'react-native';
import {Button,Field,Text,styles} from '../ui';
import type {Project} from './model';
export function PerformanceReview({project,busy,save,view}:{project:Project;busy:boolean;save:(url:string)=>void;view:(url:string)=>void}){
 const [url,setURL]=useState('');
 return <View style={styles.card}><Text style={styles.h2}>Publish → measure</Text><Text style={styles.dim}>After publishing in your social app, save the actual post URL to this export. The link remains a creator report until an authorized provider verifies publication and metrics.</Text>
 <Field accessibilityLabel="Published video URL" placeholder="Paste Instagram or TikTok post URL" value={url} onChangeText={setURL} editable={!busy} autoCapitalize="none" autoCorrect={false}/>
 <Button secondary label="Link published post to this video" disabled={busy||!url.trim()||!project.exports.some(e=>e.status==='done')} onPress={()=>save(url.trim())}/>
 {project.publications?.map(p=><View key={p.id} style={{gap:6}}><Text>Creator-reported publication · {new Date(p.reportedAt).toLocaleDateString()}</Text><Text style={styles.dim}>Views and engagement unavailable. Export, source script and editing decisions remain linked locally.</Text><Button secondary label="View linked publication" disabled={busy} onPress={()=>view(p.url)}/></View>)}
 <Text style={styles.dim}>Recommendations need repeated, verified observations. One successful post cannot establish that a hook, edit or format caused its performance. Provider measurement is pending integration approval.</Text></View>;
}
