import {useState} from 'react';import {View} from 'react-native';
import {Button,Disclosure,Field,Text,styles} from '../ui';
import type {Project} from './model';
export function PerformanceReview({project,busy,save,view}:{project:Project;busy:boolean;save:(url:string)=>void;view:(url:string)=>void}){
 const [url,setURL]=useState(''),posts=project.publications??[];
 return <Disclosure label="Already posted it?" detail={posts.length?`${posts.length} link${posts.length===1?'':'s'} saved`:'Save the link with this video'}><View style={{gap:12}}>
 <Field accessibilityLabel="Link to your post" placeholder="Paste the TikTok or Instagram link" value={url} onChangeText={setURL} editable={!busy} autoCapitalize="none" autoCorrect={false}/>
 <Button secondary label="Save the link" disabled={busy||!url.trim()||!project.exports.some(e=>e.status==='done')} onPress={()=>save(url.trim())}/>
 {posts.map(p=><View key={p.id} style={styles.bar}><Text style={styles.dim}>You added this on {new Date(p.reportedAt).toLocaleDateString()}. No view count for it yet.</Text><Button secondary compact label="Open post" disabled={busy} onPress={()=>view(p.url)}/></View>)}
 </View></Disclosure>;
}
