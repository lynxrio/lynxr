import {useEffect,useMemo,useRef,useState} from 'react';
import {Switch,View} from 'react-native';
import {useRouter} from 'expo-router';
import {CryptoDigestAlgorithm,digestStringAsync,randomUUID} from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {analyzeBrief,concepts,confirmCampaign,fields,initialValues,validateCampaign} from '../../../shared/campaign';
import type {Analysis,FieldKey,SourceKind} from '../../../shared/campaign';
import {writerReleaseAvailable} from '../../../shared/product';
import {useSession} from '../../src/auth';
import {backendUrl,client} from '../../src/native-client';
import {productApi} from '../../src/product-api';
import type {CreatorRow} from '../../src/contracts';
import {useLibrary} from '../../src/library';
import {Back,Button,Disclosure,ErrorText,Field,JourneySteps,LoadingCard,Screen,styles,Text} from '../../src/ui';

const sha256=(text:string)=>digestStringAsync(CryptoDigestAlgorithm.SHA256,text);
export default function Discover(){
  const owner=useSession()!.user.id;
  return <CampaignWorkspace key={owner} owner={owner}/>;
}
function CampaignWorkspace({owner}:{owner:string}){
  const router=useRouter(),library=useLibrary();
  const allowed=writerReleaseAvailable(backendUrl,process.env.EXPO_PUBLIC_LOCAL_TEST==='1',process.env.EXPO_PUBLIC_CREATOR_QUEUE_RELEASE==='reviewed-v1');
  const api=useMemo(()=>productApi(client!,owner,{campaignWrites:allowed}),[owner,allowed]);
  const [row,setRow]=useState<CreatorRow|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const [text,setText]=useState(''),[kind,setKind]=useState<SourceKind>('manual_email'),[name,setName]=useState('Pasted brief');
  const [analysis,setAnalysis]=useState<Analysis|null>(null),[values,setValues]=useState<Partial<Record<FieldKey,string>>>({}),[brandId,setBrandId]=useState('');
  const [reviewed,setReviewed]=useState(false),[consent,setConsent]=useState(false),[campaignId,setCampaignId]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null);
  const active=useRef(false),lock=useRef(false),identity=useRef(owner);identity.current=owner;
  const current=()=>active.current&&identity.current===owner;
  useEffect(()=>{
    active.current=true;setLoading(true);
    void api.read().then(value=>{if(current())setRow(value);}).catch(()=>{if(current())setError('Couldn’t load your cloud workspace. Your brief form remains available.');}).finally(()=>{if(current())setLoading(false);});
    return()=>{active.current=false;};
  },[api]);
  const brands=(Array.isArray(row?.data.brands)?row.data.brands:[]) as {id:string;name:string}[];
  const campaigns=useMemo(()=>{
    const list=Array.isArray(row?.data.campaigns)?row.data.campaigns:[];
    return list.flatMap(c=>{try{return [validateCampaign(c,owner)];}catch{return [];}});
  },[row,owner]);
  const campaign=campaigns.find(c=>c.id===selected);
  const ideas=useMemo(()=>campaign?concepts(campaign,owner,[],new Date().toISOString()):[],[campaign,owner]);
  function invalidate(){setAnalysis(null);setValues({});setReviewed(false);setConsent(false);setCampaignId(null);}
  async function perform(run:()=>Promise<void>){
    if(lock.current)return;lock.current=true;setBusy(true);setError(null);
    try{await run();}catch(e){if(current())setError(e instanceof Error?e.message:'Couldn’t complete this operation. Your form is retained.');}
    finally{lock.current=false;if(current())setBusy(false);}
  }
  async function reload(){const next=await api.read();if(current())setRow(next);}
  async function upload(){
    const picked=await DocumentPicker.getDocumentAsync({copyToCacheDirectory:true,multiple:false,type:['text/plain','text/markdown','message/rfc822']});
    if(picked.canceled)return;
    const asset=picked.assets[0]!;
    const prefix=Paths.cache.uri.replace(/\/$/,'')+'/DocumentPicker/';
    if(!asset.uri.startsWith(prefix))throw Error('The selected import was not copied to the expected cache. Original file retained.');
    const file=new File(asset.uri);
    try {
      if(!current())return;
      if(!/\.(txt|md|eml)$/i.test(asset.name))throw Error('Choose a UTF-8 .txt, .md or .eml file. PDF and Word parsing are unavailable.');
      if(file.size>180000)throw Error('Choose a text file up to 180 KB.');
      const source=await file.text();if(!current())return;
      if(source.length>60000||source.includes('\uFFFD'))throw Error('Choose valid UTF-8 text with at most 60,000 characters.');
      invalidate();setKind('uploaded_text');setName(asset.name.slice(0,120));setText(source);
    } finally {
      try {if(file.exists)file.delete();}catch{throw Error('Couldn’t remove the temporary brief import copy. The original document and recordings were not changed.');}
    }
  }
  return <Screen>
    <Back disabled={busy} onPress={()=>router.replace('/')}/>
    <Text accessibilityRole="header" style={styles.h1}>Campaigns & ideas</Text>
    <JourneySteps steps={['Brief','Review','Concepts']} current={campaign?2:analysis?1:0}/>
    <View style={styles.card}>
      <Text style={styles.h2}>Import a brief</Text><Text style={styles.dim}>Paste your creative brief. Remove credentials and codes. Only reviewed fields and quoted evidence are saved to your workspace.</Text>
      <Disclosure label="Import options" detail="Paste an email or upload a text document">
      <Button secondary compact label="Manual email paste" disabled={busy||kind==='manual_email'} onPress={()=>{invalidate();setKind('manual_email');setName('Pasted email');}}/>
      <Button secondary compact label="Forwarded brief text" disabled={busy||kind==='forwarded_brief'} onPress={()=>{invalidate();setKind('forwarded_brief');setName('Forwarded brief');}}/>
      <Button secondary label="Upload text document" disabled={busy} onPress={()=>void perform(upload)}/>
      <Text style={styles.dim}>UTF-8 .txt, .md or .eml · up to 180 KB. PDF, Word and image parsing are unavailable; paste their extracted text.</Text>
      </Disclosure>
      <Field placeholder="Brand, product, deliverables, deadlines…" testID="campaign-brief-text" accessibilityLabel="Brief text" multiline maxLength={60000} value={text} editable={!busy} onChangeText={value=>{invalidate();setText(value);}} style={{minHeight:160,textAlignVertical:'top'}}/>
      <Button label={busy?'Working…':'Analyze brief locally'} busy={busy} disabled={busy||!text.trim()} onPress={()=>void perform(async()=>{const result=await analyzeBrief({kind,name,text},sha256);if(current()){setAnalysis(result);setValues(initialValues(result));}})}/>
      <Button secondary label="Clear current form" disabled={busy} onPress={()=>{invalidate();setText('');setSelected(null);setError(null);}}/>
    </View>
    <ErrorText message={error}/>
    {loading&&<LoadingCard label="Loading workspace brands and reviewed campaigns…"/>}
    {analysis&&<View style={styles.card}>
      <Text style={styles.h2}>Review extracted candidates</Text><Text style={styles.dim}>Explicit labels and keywords only. Sender identity and meaning are unverified. This review does not accept an agreement.</Text>
      <Text selectable style={styles.mono}>{analysis.source.name} · SHA-256 {analysis.source.sha256}</Text>
      <Text style={styles.dim}>{analysis.classifications.map(c=>c.label+' · candidate').join('; ')||'Unclassified inquiry'}</Text>
      {analysis.warnings.map(w=><Text key={w} style={styles.dim}>{w}</Text>)}
      <Text style={styles.h2}>Your workspace brand</Text>
      {!brands.length&&<Text style={styles.dim}>No cloud brands are available. Add a brand in Settings → Brands, then reload.</Text>}
      {brands.map(b=><Button key={b.id} secondary label={(brandId===b.id?'✓ ':'')+b.name} disabled={busy} onPress={()=>{setBrandId(b.id);setReviewed(false);}}/>)}
      {(Object.entries(fields) as [FieldKey,string][]).map(([key,label])=><View key={key} style={styles.spread}>
        <Text style={styles.kicker}>{label}</Text><Field testID={'campaign-field-'+key} accessibilityLabel={'Campaign '+label} multiline maxLength={4000} editable={!busy} value={values[key]||''} onChangeText={value=>{setValues(old=>({...old,[key]:value}));setReviewed(false);}}/>
        {analysis.candidates[key].length?analysis.candidates[key].map((candidate,i)=><Text key={i} selectable style={styles.dim}>{candidate.quote} · source characters {candidate.start}–{candidate.end}</Text>):<Text style={styles.dim}>Not supplied · leave blank to preserve unknown</Text>}
        {analysis.ambiguous.includes(key)&&<Text style={styles.error}>Conflicting values: choose or correct deliberately.</Text>}
      </View>)}
      <Text style={styles.dim}>I reviewed every field, conflicts and missing conditions. This is brief review, not agreement acceptance.</Text><Switch accessibilityLabel="Reviewed campaign fields" disabled={busy} value={reviewed} onValueChange={setReviewed}/>
      <Text style={styles.dim}>Save reviewed fields and quoted evidence to my Lynxr workspace.</Text><Switch accessibilityLabel="Campaign workspace storage consent" disabled={busy} value={consent} onValueChange={setConsent}/>
      {!allowed&&<Text style={styles.dim}>Cloud saving is unavailable in this build. You can review the brief here; its source has not been uploaded.</Text>}
      <Button label="Save reviewed campaign" disabled={busy||loading||!allowed||!reviewed||!consent||!brandId} onPress={()=>void perform(async()=>{
        const id=campaignId||randomUUID();setCampaignId(id);
        if(!reviewed||!consent)throw Error('Review the fields and storage consent first.');
        const confirmed=await confirmCampaign(analysis,{id,ownerId:owner,brandId,values:values as Record<FieldKey,string>,reviewed,storageConsent:consent},new Date().toISOString(),sha256);
        if(!current())return;const saved=await api.campaignSave(confirmed,row?.updated_at??null);if(current()){setRow(saved);setSelected(id);}
      })}/>
    </View>}
    <Button secondary label="Reload cloud workspace" disabled={busy||loading} onPress={()=>void perform(reload)}/>
    <Text style={styles.h2}>Reviewed campaigns</Text>
    {Array.isArray(row?.data.campaigns)&&row.data.campaigns.length>campaigns.length&&<Text style={styles.error}>Some stored campaigns are incompatible with this prototype. They remain unchanged in your workspace.</Text>}
    {!loading&&!campaigns.length&&<Text style={styles.dim}>No reviewed campaigns yet. Import a brief above.</Text>}
    {campaigns.map(c=><Button key={c.id} secondary label={c.fields.brand.value+' · '+c.fields.product.value} disabled={busy} onPress={()=>setSelected(c.id)}/>)}
    {!!campaign&&<><Text style={styles.h2}>Eight authored concepts</Text><Text style={styles.dim}>Missing conditions: {campaign.missing.map(k=>fields[k]).join(', ')||'none recorded'}. No automatic compliance guarantee.</Text>
      {ideas.map(idea=><View key={idea.id} style={styles.card}>
        <Text style={styles.h2}>{idea.rank}. {idea.title}</Text><Text style={styles.body}>{idea.direction}</Text><Text style={styles.dim}>{idea.rankBasis}</Text><Text style={styles.dim}>{idea.evidenceStatus}</Text>
        <Text style={styles.dim}>Mandatory: {idea.mandatory||'Not supplied'}</Text><Text style={styles.dim}>Prohibited: {idea.prohibited||'Not supplied'}</Text>
        <Button label={'Create '+idea.title+' template'} disabled={busy||!allowed} onPress={()=>void perform(async()=>{
          const result=await api.campaignScript(campaign.id,idea.id,row?.updated_at??null);if(!current())return;setRow(result.row);await library.refresh();if(current())router.push({pathname:'/scripts/[id]',params:{id:result.id}});
        })}/>
      </View>)}
    </>}
    <Disclosure label="Intelligence availability" detail="Live feeds are not configured"><View style={styles.card}><Text style={styles.h2}>Intelligence availability</Text><Text style={styles.dim}>No permitted live, narrative, music, visual or meme feed is configured. Authored concepts are not live trends or virality predictions.</Text><Button secondary label="Historical format examples" onPress={()=>router.push('/formats')}/></View></Disclosure>
    <Disclosure label="Gmail import" detail="Unavailable · paste a brief instead"><View style={styles.card}><Text style={styles.h2}>Gmail</Text><Text style={styles.dim}>Gmail import is unavailable in this build. Paste or upload a brief instead. Google sign-in does not grant mailbox access; no email has been read.</Text><Button secondary disabled label="Connect Gmail · unavailable" onPress={()=>{}}/></View></Disclosure>
    <Text style={styles.dim}>Campaign template scripts appear in your owner library. They are authored templates, not AI output. Review and edit before recording.</Text>
  </Screen>;
}
