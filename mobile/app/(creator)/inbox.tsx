import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,Switch,View} from 'react-native';
import {useRouter} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {generationConsentText} from '../../../shared/product';
import {shareInbox,type SharedLink} from '../../modules/lynxr-share-inbox';
import {extractBatchVideoUrls,MAX_BATCH_LINKS} from '../../src/batch-links';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {ownedBrands,type Snapshot} from '../../src/jobs';
import {backendUrl,client} from '../../src/native-client';
import {creatorQueueAvailable} from '../../src/environment';
import {productApi} from '../../src/product-api';
import {brandDisplay} from '../../src/script-display';
import {analytics} from '../../src/analytics';
import {Choice,FlowButton,FlowError,FlowField,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';

type QueueItem = {
 key: string;
 url: string;
 shareId: string | null;
 createdAt: string | null;
};

type ItemResult =
 | { status: 'submitting' }
 | { status: 'queued'; scriptId: string }
 | { status: 'failed'; message: string };

export default function InboxScreen(){
 const owner=useSession()!.user.id,router=useRouter(),api=useMemo(()=>productApi(client!,owner),[owner]),{data,refresh}=useLibrary();
 const snapshot=data?.mobile as Snapshot|undefined;
 const brands=useMemo(()=>ownedBrands(data?.brands),[data?.brands]);
 const generationUnavailable=!creatorQueueAvailable(backendUrl,process.env.EXPO_PUBLIC_LOCAL_TEST==='1',process.env.EXPO_PUBLIC_CREATOR_QUEUE_RELEASE==='reviewed-v1');

 const alive=useRef(true),lock=useRef(false),seq=useRef(0),ownerRef=useRef(owner);
 ownerRef.current=owner;
 const isCurrent=()=>alive.current&&ownerRef.current===owner;

 const [shared,setShared]=useState<SharedLink[]>([]);
 const [pasted,setPasted]=useState<QueueItem[]>([]);
 const [pasteText,setPasteText]=useState('');
 const [selected,setSelected]=useState<Record<string,boolean>>({});
 const [results,setResults]=useState<Record<string,ItemResult>>({});
 const [brand,setBrand]=useState('');
 const [consent,setConsent]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);

 const items=useMemo<QueueItem[]>(()=>{
  const fromShare:QueueItem[]=shared.map(s=>({key:'share:'+s.id,url:s.url,shareId:s.id,createdAt:s.createdAt}));
  return [...fromShare,...pasted];
 },[shared,pasted]);

 const selectedItems=useMemo(()=>items.filter(i=>selected[i.key]!==false&&results[i.key]?.status!=='queued'),[items,selected,results]);
 const selectedBrand=brands.find(b=>b.id===brand);

 async function load(){
  const n=++seq.current;setLoading(true);
  try{
   const links=await shareInbox.list(owner);
   if(alive.current&&n===seq.current){
    setShared(links);
    setSelected(prev=>{
     const next={...prev};
     for(const s of links){const k='share:'+s.id;if(!(k in next))next[k]=true;}
     return next;
    });
    setError(null);
   }
  }catch{
   if(alive.current&&n===seq.current)setError('Couldn’t open this account’s share queue. Unlock your iPhone and retry.');
  }finally{
   if(alive.current&&n===seq.current)setLoading(false);
  }
 }

 useEffect(()=>{
  alive.current=true;void load();
  const sub=AppState.addEventListener('change',s=>{if(s==='active'&&!lock.current)void load();});
  return()=>{alive.current=false;seq.current++;sub.remove();};
 },[owner]);

 function addPastedLinks(){
  const parsed=extractBatchVideoUrls(pasteText,MAX_BATCH_LINKS);
  if(!parsed.urls.length){
   setError('No valid Instagram or TikTok video links found. Paste one or more full video URLs.');
   return;
  }
  const existingUrls=new Set(items.map(i=>i.url));
  const added:QueueItem[]=[];
  const nextSelected:Record<string,boolean>={...selected};
  for(const url of parsed.urls){
   if(existingUrls.has(url))continue;
   const key='paste:'+randomUUID();
   added.push({key,url,shareId:null,createdAt:null});
   nextSelected[key]=true;
  }
  setPasted(prev=>[...prev,...added]);
  setSelected(nextSelected);
  setPasteText('');
  setError(null);
  const parts=[`Added ${added.length} link${added.length===1?'':'s'} to batch queue.`];
  if(parsed.skippedDuplicates)parts.push(`${parsed.skippedDuplicates} duplicate skipped.`);
  if(parsed.invalid)parts.push(`${parsed.invalid} unrecognized item${parsed.invalid===1?'':'s'} ignored.`);
  if(parsed.truncated)parts.push(`Limit is ${MAX_BATCH_LINKS} links per paste.`);
  setNotice(parts.join(' '));
 }

 async function saveLibraryOnly(targets:QueueItem[]){
  if(lock.current||!targets.length)return;
  lock.current=true;setBusy(true);setError(null);setNotice(null);
  let savedCount=0;
  try{
   for(const item of targets){
    if(!isCurrent())return;
    const sourceId=item.shareId?'share_'+item.shareId:'batch_'+randomUUID();
    await api.sourceSave({id:sourceId,url:item.url});
    if(item.shareId)await shareInbox.acknowledge(item.shareId,owner);
    else setPasted(prev=>prev.filter(p=>p.key!==item.key));
    savedCount++;
   }
   if(!isCurrent())return;
   await refresh();await load();
   if(isCurrent())setNotice(`Saved ${savedCount} reference${savedCount===1?'':'s'} to your cloud library. No AI processing has started.`);
  }catch(e){
   if(isCurrent()){
    setError(e instanceof Error?e.message:'Couldn’t confirm the cloud save. Remaining links are kept for retry.');
    const kept=await shareInbox.list(owner).catch(()=>null);
    if(isCurrent()&&kept)setShared(kept);
   }
  }finally{
   lock.current=false;if(isCurrent())setBusy(false);
  }
 }

 async function analyzeBatch(){
  if(lock.current||!selectedItems.length||!consent)return;
  if(generationUnavailable){setError('Generation is awaiting release verification. You can still save links to your library.');return;}
  if(brand&&!selectedBrand){setError('Selected brand is unavailable. Refresh your workspace before analyzing.');return;}
  if(snapshot?.deletionPending){setError('Account deletion is pending; new analysis is disabled.');return;}

  lock.current=true;setBusy(true);setError(null);setNotice(null);
  let queued=0,failed=0;
  try{
   for(const item of selectedItems){
    if(!isCurrent())return;
    setResults(prev=>({...prev,[item.key]:{status:'submitting'}}));
    try{
     const id=await api.submit({
      id:randomUUID(),
      userId:owner,
      url:item.url,
      brand,
      consent:true,
      contract:'creator-v1',
     });
     if(!isCurrent())return;
     if(item.shareId){
      await shareInbox.acknowledge(item.shareId,owner).catch(()=>undefined);
     }
     analytics.capture(owner,{event:'mobile_generation_acknowledged',kind:brand?'brand':'original'});
     setResults(prev=>({...prev,[item.key]:{status:'queued',scriptId:id}}));
     queued++;
    }catch(e){
     if(!isCurrent())return;
     failed++;
     setResults(prev=>({...prev,[item.key]:{status:'failed',message:e instanceof Error?e.message:'Couldn’t queue this link. Retained for retry.'}}));
    }
   }
   if(!isCurrent())return;
   await refresh();
   await load();
   setNotice(`Batch complete: ${queued} queued for analysis${failed?`, ${failed} failed (kept for retry)`:''}.`);
  }finally{
   lock.current=false;if(isCurrent())setBusy(false);
  }
 }

 async function discard(item:QueueItem){
  if(lock.current)return;
  lock.current=true;setBusy(true);
  try{
   if(item.shareId){await shareInbox.acknowledge(item.shareId,owner);await load();}
   else setPasted(prev=>prev.filter(p=>p.key!==item.key));
  }catch{
   if(isCurrent())setError('Couldn’t discard this link. Retry after checking your account.');
  }finally{
   lock.current=false;if(isCurrent())setBusy(false);
  }
 }

 function toggleAll(value:boolean){
  const next:Record<string,boolean>={};
  for(const i of items)if(results[i.key]?.status!=='queued')next[i.key]=value;
  setSelected(next);
 }

 return <FlowScreen title="Direct share & mass analysis." detail="Share links straight from TikTok or Instagram to Lynxr without copy-pasting, or paste multiple links below to analyze in one batch." footer={<FlowButton secondary label="Back to home" disabled={busy} onPress={()=>router.replace('/')}/>}>
  <FlowError message={error}/>{notice&&<FlowText>{notice}</FlowText>}
  {!shareInbox.available&&<FlowText quiet>Share Extension storage is unavailable in this build. You can still paste multiple video links below.</FlowText>}
  {generationUnavailable&&<FlowText quiet>Batch AI generation is awaiting release verification. Saving links to your library still works.</FlowText>}

  <View style={flowStyles.card}>
   <FlowText>Paste multiple links</FlowText>
   <FlowText quiet>One per line or separated by spaces (up to {MAX_BATCH_LINKS} Instagram/TikTok links at a time).</FlowText>
   <FlowField label="Video links" placeholder="https://www.tiktok.com/@creator/video/…&#10;https://www.instagram.com/reel/…" multiline value={pasteText} onChangeText={setPasteText} editable={!busy} autoCapitalize="none" autoCorrect={false} style={{minHeight:110,textAlignVertical:'top'}}/>
   <FlowButton secondary label="Add links to batch queue" disabled={busy||!pasteText.trim()} onPress={addPastedLinks}/>
  </View>

  {loading&&<FlowText>Loading links shared from TikTok/Instagram…</FlowText>}
  {!loading&&items.length===0&&!error&&<FlowText>No links waiting. In TikTok or Instagram, tap Share → Lynxr → Analyze in Lynxr, or paste multiple links above.</FlowText>}

  {items.length>0&&<View style={flowStyles.card}>
   <FlowText>Batch queue · {selectedItems.length} of {items.length} selected</FlowText>
   <View style={flowStyles.row}>
    <FlowButton secondary label="Select all" disabled={busy} onPress={()=>toggleAll(true)}/>
    <FlowButton secondary label="Clear selection" disabled={busy} onPress={()=>toggleAll(false)}/>
   </View>
   <FlowText quiet>Intended brand for this batch</FlowText>
   <View style={flowStyles.row}>
    <Choice label="Original (no brand)" selected={brand===''} disabled={busy} onPress={()=>setBrand('')}/>
    {brands.map(b=><Choice key={b.id} label={brandDisplay(b)} selected={brand===b.id} disabled={busy} onPress={()=>setBrand(b.id)}/>)}
   </View>
   <View style={flowStyles.row}>
    <View style={{flex:1}}><FlowText quiet>{generationConsentText}</FlowText></View>
    <Switch accessibilityLabel="Content rights and AI processing consent for selected batch" value={consent} disabled={busy} onValueChange={setConsent}/>
   </View>
   <FlowButton label={busy?'Analyzing batch…':`Analyze ${selectedItems.length} video${selectedItems.length===1?'':'s'}`} busy={busy} disabled={loading||busy||!selectedItems.length||!consent||generationUnavailable||!!snapshot?.deletionPending} onPress={()=>void analyzeBatch()}/>
   <FlowButton secondary label={`Save ${selectedItems.length} to library (no AI)`} disabled={loading||busy||!selectedItems.length} onPress={()=>void saveLibraryOnly(selectedItems)}/>
  </View>}

  {items.map(item=>{
   const res=results[item.key];
   const isSelected=selected[item.key]!==false&&res?.status!=='queued';
   return <View key={item.key} style={flowStyles.card}>
    <View style={flowStyles.row}>
     {res?.status!=='queued'&&<Choice label={isSelected?'Selected':'Select'} selected={isSelected} disabled={busy} onPress={()=>setSelected(prev=>({...prev,[item.key]:!isSelected}))}/>}
     <FlowText quiet>{item.shareId?'Shared from app':'Added in batch'}{item.createdAt?` · ${new Date(item.createdAt).toLocaleString()}`:''}</FlowText>
    </View>
    <FlowText>{item.url}</FlowText>
    {res?.status==='submitting'&&<FlowText quiet>Queueing for analysis…</FlowText>}
    {res?.status==='queued'&&<><FlowText>Queued for analysis.</FlowText><FlowButton secondary label="Open script" onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:res.scriptId}})}/></>}
    {res?.status==='failed'&&<FlowError message={res.message}/>}
    {res?.status!=='queued'&&<View style={flowStyles.row}>
     <FlowButton secondary label="Review single" disabled={busy} onPress={()=>router.push({pathname:'/create',params:{url:item.url}})}/>
     <FlowButton secondary label="Discard" disabled={busy} onPress={()=>Alert.alert('Discard this link?','Removes this link from your local queue.',[{text:'Cancel',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>void discard(item)}])}/>
    </View>}
   </View>;
  })}

  <FlowButton secondary label="Refresh shared queue" disabled={busy||loading} onPress={()=>void load()}/>
 </FlowScreen>;
}
