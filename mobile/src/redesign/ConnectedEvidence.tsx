import {useState} from 'react';
import {View} from 'react-native';
import type {AccountEvidence} from '../../../shared/social-evidence';
import {FlowButton,FlowError,FlowText,flowStyles} from './ui';
const number=(n:number|null)=>n===null?'Unavailable':n.toLocaleString();
export function ConnectedEvidence({records,loading,error,busy=false,refresh,view,create}:{
 records:AccountEvidence[]|null;loading:boolean;error:string|null;busy?:boolean;refresh:()=>void;view:(url:string)=>void;create:(url:string)=>void;
}){
 const [limit,setLimit]=useState(3);
 if(!loading&&!error&&records?.length===0)return null;
 return <View style={flowStyles.card}>
  <FlowText>Connected account observations</FlowText>
  {loading&&<FlowText quiet>Loading authorized account evidence…</FlowText>}
  <FlowError message={error}/>
  {records?.map(a=><View key={a.platform+a.handle} style={{gap:12}}>
   <FlowText>TikTok · @{a.handle}</FlowText>
   <FlowText quiet>Official Display API · observed {new Date(a.snapshot.observedAt).toLocaleString()}</FlowText>
   <FlowText>{number(a.snapshot.account.followers)} followers · {number(a.snapshot.account.publicVideos)} public videos</FlowText>
   <FlowText quiet>{a.snapshot.videos.length} public videos returned, up to {a.snapshot.coverage.limit}.{a.snapshot.coverage.hasMore?' More videos exist beyond this sample.':''} These are account observations, not platform-wide trends. Watch time and retention are unavailable.</FlowText>
   {a.snapshot.videos.length===0&&<FlowText quiet>No public videos were returned by this authorized account.</FlowText>}
   {a.snapshot.videos.slice(0,limit).map(v=><View key={v.id} style={{gap:8}}>
    <FlowText>{v.caption||'TikTok video'}</FlowText>
    <FlowText quiet>{number(v.views)} views · {number(v.likes)} likes · {number(v.comments)} comments</FlowText>
    <FlowText quiet>{v.publishedAt?`Published ${new Date(v.publishedAt).toLocaleDateString()}`:'Publication date unavailable'}</FlowText>
    {v.url?<><FlowButton secondary label="View source video" disabled={busy} onPress={()=>view(v.url!)}/><FlowButton secondary label="Create from this video" disabled={busy} onPress={()=>create(v.url!)}/></>:<FlowText quiet>The provider did not return a playable source link.</FlowText>}
   </View>)}
  </View>)}
  {records?.some(a=>a.snapshot.videos.length>limit)&&<FlowButton secondary label="Show more observed videos" disabled={busy} onPress={()=>setLimit(limit+5)}/>}
  <FlowButton secondary label="Reload saved account observations" disabled={busy||loading} onPress={refresh}/>
 </View>;
}
