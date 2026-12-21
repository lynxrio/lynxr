import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,View} from 'react-native';
import {useRouter} from 'expo-router';
import {shareInbox,type SharedLink} from '../../modules/lynxr-share-inbox';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {client} from '../../src/native-client';
import {productApi} from '../../src/product-api';
import {FlowButton,FlowError,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
export default function InboxScreen(){
 const owner=useSession()!.user.id,router=useRouter(),api=useMemo(()=>productApi(client!,owner),[owner]),{refresh}=useLibrary();
 const alive=useRef(true),lock=useRef(false),seq=useRef(0);
 const [items,setItems]=useState<SharedLink[]>([]),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 async function load(){const n=++seq.current;setLoading(true);try{const links=await shareInbox.list(owner);if(alive.current&&n===seq.current){setItems(links);setError(null);}}catch{if(alive.current&&n===seq.current)setError('Couldn’t open this account’s share inbox. Unlock your iPhone and retry.');}finally{if(alive.current&&n===seq.current)setLoading(false);}}
 useEffect(()=>{alive.current=true;void load();const sub=AppState.addEventListener('change',s=>{if(s==='active'&&!lock.current)void load();});return()=>{alive.current=false;seq.current++;sub.remove();};},[owner]);
 async function save(links:SharedLink[]){if(lock.current)return;lock.current=true;setBusy(true);setError(null);setNotice(null);try{
  for(const item of links){if(!alive.current)return;await api.sourceSave({id:'share_'+item.id,url:item.url});await shareInbox.acknowledge(item.id,owner);}
  if(!alive.current)return;await refresh();await load();if(alive.current)setNotice('References saved to your cloud library. No AI processing has started.');
 }catch(e){if(alive.current){setError(e instanceof Error?e.message:'Couldn’t confirm the cloud save. The link is retained for retry.');const kept=await shareInbox.list(owner).catch(()=>null);if(alive.current&&kept)setItems(kept);}}finally{lock.current=false;if(alive.current)setBusy(false);}}
 async function discard(item:SharedLink){if(lock.current)return;lock.current=true;setBusy(true);try{await shareInbox.acknowledge(item.id,owner);await load();}catch{if(alive.current)setError('Couldn’t discard this link. Retry after checking your account.');}finally{lock.current=false;if(alive.current)setBusy(false);}}
 return <FlowScreen title="Saved for later." detail="Links shared to Lynxr stay on this iPhone until you save them to your cloud library. Processing always needs a separate confirmation." footer={<FlowButton secondary label="Back to home" disabled={busy} onPress={()=>router.replace('/')}/>}>
  <FlowError message={error}/>{notice&&<FlowText>{notice}</FlowText>}
  {!shareInbox.available&&<FlowText>Share Extension storage is unavailable in this build. You can still paste a video link manually.</FlowText>}
  {loading&&<FlowText>Loading this account’s saved links…</FlowText>}
  {!loading&&items.length===0&&!error&&<FlowText>No shared links waiting. In Instagram or TikTok, share a video link to Lynxr. You can keep browsing without opening the app.</FlowText>}
  {items.length>1&&<FlowButton label={busy?'Saving…':'Save all to library'} busy={busy} disabled={loading} onPress={()=>void save(items)}/>}
  {items.map(item=><View key={item.id} style={flowStyles.card}><FlowText>{item.url}</FlowText><FlowText quiet>Saved on this iPhone · {new Date(item.createdAt).toLocaleString()} · awaiting cloud save</FlowText><FlowButton label="Save to library" busy={busy} disabled={loading} onPress={()=>void save([item])}/><FlowButton secondary label="Review for script creation" disabled={busy} onPress={()=>router.push({pathname:'/create',params:{url:item.url}})}/><FlowButton secondary label="Discard local link" disabled={busy} onPress={()=>Alert.alert('Discard this link?','Only this account’s selected local capture is removed.',[{text:'Cancel',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>void discard(item)}])}/></View>)}
  <FlowButton secondary label="Refresh inbox" disabled={busy||loading} onPress={()=>void load()}/>
  <FlowButton label="Paste a video link" onPress={()=>router.push('/create')} disabled={busy}/>
 </FlowScreen>;
}
