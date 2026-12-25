import {View} from 'react-native';
import {pastedVideo} from '../pasted';
import {PasteButton} from '../redesign/PasteButton';
import {Button,Disclosure,Text,styles} from '../ui';
import type {Project} from './model';
export function PerformanceReview({project,busy,save,view}:{project:Project;busy:boolean;save:(url:string)=>void;view:(url:string)=>void}){
 const posts=project.publications??[];
 return <Disclosure label="Already posted it?" detail={posts.length?`${posts.length} link${posts.length===1?'':'s'} saved`:'Save the link with this video'}><View style={{gap:12}}>
 <PasteButton disabled={busy||!project.exports.some(e=>e.status==='done')} hint="Copy the link to your post, then tap paste." take={text=>{const url=pastedVideo(text);if(!url)return false;save(url);return true;}}/>
 {posts.map(p=><View key={p.id} style={styles.bar}><Text style={styles.dim}>You added this on {new Date(p.reportedAt).toLocaleDateString()}. No view count for it yet.</Text><Button secondary compact label="Open post" disabled={busy} onPress={()=>view(p.url)}/></View>)}
 </View></Disclosure>;
}
