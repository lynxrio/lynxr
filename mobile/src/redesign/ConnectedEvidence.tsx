import {useState} from 'react';
import {View} from 'react-native';
import type {AccountEvidence} from '../../../shared/social-evidence';
import {color,LoadingCard,Text,styles} from '../ui';
import {FlowButton,FlowError,FlowText,More} from './ui';
const count=(n:number|null,what:string)=>n===null?`${what} not shared`:`${n.toLocaleString()} ${what}`;
export function ConnectedEvidence({records,loading,error,busy=false,refresh,view,create}:{
 records:AccountEvidence[]|null;loading:boolean;error:string|null;busy?:boolean;refresh:()=>void;view:(url:string)=>void;create:(url:string)=>void;
}){
 const [limit,setLimit]=useState(3);
 if(!loading&&!error&&records?.length===0)return null;
 if(loading&&!records)return <LoadingCard label="Getting your videos…"/>;
 return <View style={{gap:16}}>
  <FlowError message={error}/>
  {!!error&&<FlowButton secondary label="Try again" disabled={busy||loading} onPress={refresh}/>}
  {records?.map(a=><View key={a.platform+a.handle} style={{gap:6}}>
   <Text style={styles.h2}>Your videos</Text>
   <FlowText quiet>{count(a.snapshot.account.followers,'followers')} · {count(a.snapshot.account.publicVideos,'public videos')}</FlowText>
   {a.snapshot.videos.length===0&&<FlowText quiet>TikTok didn’t send back any public videos for this account.</FlowText>}
   {a.snapshot.videos.slice(0,limit).map(v=><View key={v.id} style={{gap:4,paddingVertical:12,borderBottomWidth:1,borderBottomColor:color.edge}}>
    <Text own={!!v.caption} numberOfLines={2} style={[styles.body,{fontWeight:'500'}]}>{v.caption||'TikTok video'}</Text>
    <Text style={[styles.dim,{fontVariant:['tabular-nums']}]}>{count(v.views,'views')} · {count(v.likes,'likes')} · {count(v.comments,'comments')}</Text>
    <FlowText quiet>{v.publishedAt?`Posted ${new Date(v.publishedAt).toLocaleDateString()}`:'No post date'}</FlowText>
    {v.url?<View style={{flexDirection:'row',gap:4,marginLeft:-16}}><FlowButton quiet compact label="Watch" disabled={busy} onPress={()=>view(v.url!)}/><FlowButton quiet compact label="Make one like it" disabled={busy} onPress={()=>create(v.url!)}/></View>:<FlowText quiet>TikTok didn’t send a link for this one.</FlowText>}
   </View>)}
   <More label="About these numbers"><FlowText quiet>From <Text own style={styles.dim}>@{a.handle}</Text> through TikTok’s official connection, seen {new Date(a.snapshot.observedAt).toLocaleString()}. {a.snapshot.videos.length} public videos came back, up to {a.snapshot.coverage.limit}.{a.snapshot.coverage.hasMore?' You have more than this.':''} They’re your own counts, not trends across TikTok. Watch time isn’t included.</FlowText></More>
  </View>)}
  {records?.some(a=>a.snapshot.videos.length>limit)&&<FlowButton secondary label="Show more" disabled={busy} onPress={()=>setLimit(limit+5)}/>}
 </View>;
}
