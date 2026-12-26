import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,Pressable,View} from 'react-native';
import {useRouter} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {generationConsentText} from '../../../shared/product';
import {shareInbox,type SharedLink} from '../../modules/lynxr-share-inbox';
import {extractBatchVideoUrls,MAX_BATCH_LINKS} from '../../src/batch-links';
import {useSession} from '../../src/auth';
import {PasteButton} from '../../src/redesign/PasteButton';
import {useLibrary} from '../../src/library';
import {ownedBrands,type Snapshot} from '../../src/jobs';
import {backendUrl,client} from '../../src/native-client';
import {creatorQueueAvailable} from '../../src/environment';
import {productApi} from '../../src/product-api';
import {phone} from '../../src/phone';
import {HeldError,proHelps} from '../../src/phone-check';
import {brandDisplay} from '../../src/script-display';
import {analytics} from '../../src/analytics';
import {Agree,Choice,FlowButton,FlowError,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
import {color,Icon,LoadingCard,Text,styles} from '../../src/ui';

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
 const [selected,setSelected]=useState<Record<string,boolean>>({});
 const [results,setResults]=useState<Record<string,ItemResult>>({});
 const [brand,setBrand]=useState('');
 const [consent,setConsent]=useState(false);
 const [error,setError]=useState<string|null>(null),[pro,setPro]=useState(false);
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
   if(alive.current&&n===seq.current)setError('We couldn’t open the links you shared. Unlock your phone and try again.');
  }finally{
   if(alive.current&&n===seq.current)setLoading(false);
  }
 }

 useEffect(()=>{
  alive.current=true;void load();
  const sub=AppState.addEventListener('change',s=>{if(s==='active'&&!lock.current)void load();});
  return()=>{alive.current=false;seq.current++;sub.remove();};
 },[owner]);

 function addPastedLinks(text:string){
  const parsed=extractBatchVideoUrls(text,MAX_BATCH_LINKS);
  if(!parsed.urls.length)return false;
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
  setError(null);
  const parts=[`Added ${added.length} link${added.length===1?'':'s'}.`];
  if(parsed.skippedDuplicates)parts.push(`Skipped ${parsed.skippedDuplicates} you had twice.`);
  if(parsed.invalid)parts.push(`${parsed.invalid} didn’t look like a video link.`);
  if(parsed.truncated)parts.push(`${MAX_BATCH_LINKS} at a time is the most.`);
  setNotice(parts.join(' '));
  return true;
 }

 async function saveLibraryOnly(targets:QueueItem[]){
  if(lock.current||!targets.length)return;
  lock.current=true;setBusy(true);setError(null);setNotice(null);setPro(false);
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
   if(isCurrent())setNotice(`Saved ${savedCount} to your library. No scripts started.`);
  }catch(e){
   if(isCurrent()){
    setError(e instanceof Error?e.message:'We couldn’t tell if that saved. The rest are still here, so try again.');
    const kept=await shareInbox.list(owner).catch(()=>null);
    if(isCurrent()&&kept)setShared(kept);
   }
  }finally{
   lock.current=false;if(isCurrent())setBusy(false);
  }
 }

 async function analyzeBatch(){
  if(lock.current||!selectedItems.length||!consent)return;
  if(generationUnavailable){setError('Script writing isn’t on in this version yet. You can still save links to your library.');return;}
  if(brand&&!selectedBrand){setError('We can’t find that brand. Pick another one.');return;}
  if(snapshot?.deletionPending){setError('Your account is being deleted, so new scripts are off.');return;}

  lock.current=true;setBusy(true);setError(null);setNotice(null);setPro(false);
  let queued=0,failed=0;
  try{
   try{await phone.clear(owner);}catch(e){if(isCurrent()){setError(e instanceof Error?e.message:'That didn’t work. Try again.');setPro(e instanceof HeldError&&proHelps(e.hold));}return;}
   if(!isCurrent())return;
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
     setResults(prev=>({...prev,[item.key]:{status:'failed',message:e instanceof Error?e.message:'This one didn’t send. It’s still here, so try again.'}}));
    }
   }
   if(!isCurrent())return;
   await refresh();
   await load();
   setNotice(`Writing ${queued} script${queued===1?'':'s'}.${failed?` ${failed} didn’t send and ${failed===1?'is':'are'} still here.`:''}`);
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
   if(isCurrent())setError('We couldn’t remove that link. Try again.');
  }finally{
   lock.current=false;if(isCurrent())setBusy(false);
  }
 }

 function toggleAll(value:boolean){
  const next:Record<string,boolean>={};
  for(const i of items)if(results[i.key]?.status!=='queued')next[i.key]=value;
  setSelected(next);
 }

 const open=items.filter(i=>results[i.key]?.status!=='queued'),count=selectedItems.length,all=open.length>0&&count===open.length;
 return <FlowScreen page="Script" title="Paste a few videos" onBack={()=>{if(!busy){if(router.canGoBack())router.back();else router.dismissTo('/');}}} onRefresh={()=>{if(!busy)void load();}} refreshing={loading&&items.length>0}
  footer={open.length>0?<>
   <FlowButton label={busy?'Sending them over':count===1?'Write 1 script':`Write ${count} scripts`} busy={busy} disabled={loading||busy||!count||!consent||generationUnavailable||!!snapshot?.deletionPending} onPress={()=>void analyzeBatch()}/>
   <FlowButton quiet label="Just save them" disabled={loading||busy||!count} onPress={()=>void saveLibraryOnly(selectedItems)}/>
  </>:undefined}>
  <FlowError message={error}/>{pro&&<FlowButton label="See lynxr pro" onPress={()=>router.push('/plan')}/>}{notice&&<Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text>}
  {!shareInbox.available&&<FlowText quiet>Sharing straight from tiktok or instagram isn’t on in this version. Pasting works.</FlowText>}
  {generationUnavailable&&<FlowText quiet>Script writing isn’t on in this version yet. You can still save links.</FlowText>}

  <PasteButton disabled={busy} take={addPastedLinks} hint={`One link or a whole list. Copy more and paste again, up to ${MAX_BATCH_LINKS}.`}/>

  {loading&&!items.length&&<LoadingCard label="Getting the links you shared…"/>}
  {!loading&&items.length===0&&!error&&<FlowText quiet>No links waiting. {shareInbox.available?'In tiktok or instagram, tap share, then lynxr, and it lands here.':'Paste some above.'}</FlowText>}

  {items.length>0&&<View>
   <View style={[styles.bar,{minHeight:44}]}><Text style={styles.kicker}>{count} of {open.length} picked</Text>{open.length>1&&<FlowButton quiet compact label={all?'Clear':'Pick all'} disabled={busy} onPress={()=>toggleAll(!all)}/>}</View>
   {items.map(item=>{
    const res=results[item.key],sent=res?.status==='queued',on=selected[item.key]!==false&&!sent;
    return <View key={item.key} style={{paddingVertical:10,gap:2,borderBottomWidth:1,borderBottomColor:color.edge}}>
     <Pressable accessibilityRole="checkbox" accessibilityLabel={item.url} accessibilityState={{checked:on,disabled:busy||sent}} disabled={busy||sent} onPress={()=>setSelected(prev=>({...prev,[item.key]:!on}))} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:12}}>
      <Icon name={sent?'checkmark':on?'checkmark.circle.fill':'circle'} fallback={on||sent?'✓':'○'} size={24} tint={on||sent?color.ink:color.dim}/>
      <View style={{flex:1,gap:2}}><Text own numberOfLines={2} style={styles.body}>{item.url.replace(/^https?:\/\/(www\.)?/,'')}</Text>
       {(item.shareId||res)&&<Text accessibilityLiveRegion="polite" style={styles.dim}>{res?.status==='submitting'?'Sending':sent?'Writing your script':`Shared${item.createdAt?` ${new Date(item.createdAt).toLocaleDateString()}`:''}`}</Text>}</View>
     </Pressable>
     {res?.status==='failed'&&<FlowError message={res.message}/>}
     <View style={{flexDirection:'row',marginLeft:20}}>{res?.status==='queued'?<FlowButton quiet compact label="Open script" onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:res.scriptId}})}/>:<>
      <FlowButton quiet compact label="Just this one" accessibilityLabel="Review this video on its own" disabled={busy} onPress={()=>router.push({pathname:'/create',params:{url:item.url}})}/>
      <FlowButton quiet compact label="Remove" disabled={busy} onPress={()=>Alert.alert('remove this link?','It comes off this list. The video itself isn’t touched.',[{text:'cancel',style:'cancel'},{text:'remove',style:'destructive',onPress:()=>void discard(item)}])}/>
     </>}</View>
    </View>;
   })}
  </View>}

  {open.length>0&&<>
   <View style={{gap:10}}><Text style={styles.kicker}>Who are they for?</Text>
    <View style={flowStyles.row}>
     <Choice label="Just me" selected={brand===''} disabled={busy} onPress={()=>setBrand('')}/>
     {brands.map(b=><Choice key={b.id} own label={brandDisplay(b)} selected={brand===b.id} disabled={busy} onPress={()=>setBrand(b.id)}/>)}
    </View></View>
   <Agree label="Content rights and AI processing consent for the picked videos" value={consent} disabled={busy} onChange={setConsent}>{generationConsentText}</Agree>
  </>}
 </FlowScreen>;
}
