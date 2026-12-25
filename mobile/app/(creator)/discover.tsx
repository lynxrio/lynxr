import {openPage} from '../../src/redesign/pages';
import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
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
import {Agree,Choice,flowStyles,More} from '../../src/redesign/ui';
import {Back,Button,Disclosure,ErrorText,Field,JourneySteps,LoadingCard,NavigationRow,Screen,styles,Text} from '../../src/ui';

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
  const [editingBrief,setEditingBrief]=useState(false);
  const active=useRef(false),lock=useRef(false),identity=useRef(owner);identity.current=owner;
  const current=()=>active.current&&identity.current===owner;
  useEffect(()=>{
    active.current=true;setLoading(true);
    void api.read().then(value=>{if(current())setRow(value);}).catch(()=>{if(current())setError('Couldn’t load your brands and briefs. You can still paste one here.');}).finally(()=>{if(current())setLoading(false);});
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
    try{await run();}catch(e){if(current())setError(e instanceof Error?e.message:'That didn’t work. What you typed is still here.');}
    finally{lock.current=false;if(current())setBusy(false);}
  }
  async function reload(){const next=await api.read();if(current())setRow(next);}
  async function upload(){
    const picked=await DocumentPicker.getDocumentAsync({copyToCacheDirectory:true,multiple:false,type:['text/plain','text/markdown','message/rfc822']});
    if(picked.canceled)return;
    const asset=picked.assets[0]!;
    const prefix=Paths.cache.uri.replace(/\/$/,'')+'/DocumentPicker/';
    if(!asset.uri.startsWith(prefix))throw Error('Couldn’t read that file. Try again, or paste the text.');
    const file=new File(asset.uri);
    try {
      if(!current())return;
      if(!/\.(txt|md|eml)$/i.test(asset.name))throw Error('Pick a .txt, .md or .eml file. For a PDF or Word file, paste the text instead.');
      if(file.size>180000)throw Error('That file is too big. Keep it under 180 KB.');
      const source=await file.text();if(!current())return;
      if(source.length>60000||source.includes('\uFFFD'))throw Error('We couldn’t read that text, or it’s over 60,000 characters.');
      invalidate();setKind('uploaded_text');setName(asset.name.slice(0,120));setText(source);
    } finally {
      try {if(file.exists)file.delete();}catch{throw Error('Couldn’t remove our temporary copy of that file. Your original wasn’t changed.');}
    }
  }
  const step=campaign?2:analysis&&!editingBrief?1:0;
  function back(){if(step===2){setSelected(null);setEditingBrief(true);}else if(step===1)setEditingBrief(true);else if(router.canGoBack())router.back();else openPage(router,'library');}
  return <Screen scrollKey={String(step)} onRefresh={()=>void perform(reload)}>
    <Back label="Back" disabled={busy} onPress={back}/>
    <View style={{gap:12}}>
      <Text accessibilityRole="header" style={styles.h1}>{step===2?'pick an idea':step===1?'did we get it right?':'got a brief?'}</Text>
      <JourneySteps steps={['Brief','Check','Ideas']} current={step}/>
    </View>
    <ErrorText message={error}/>
    {step===0&&<>
      <Text style={styles.dim}>Paste what the brand sent. We’ll pull out the details, then you check them. Take out any passwords or codes first.</Text>
      <Field placeholder="brand, product, what they want, when it’s due" testID="campaign-brief-text" accessibilityLabel="Brief text" multiline maxLength={60000} value={text} editable={!busy} onChangeText={value=>{invalidate();setText(value);}} style={{minHeight:180,textAlignVertical:'top'}}/>
      <Button label={busy?'Reading it':'Read the brief'} busy={busy} disabled={busy||!text.trim()} onPress={()=>{if(analysis){setEditingBrief(false);return;}void perform(async()=>{const result=await analyzeBrief({kind,name,text},sha256);if(current()){setAnalysis(result);setValues(initialValues(result));setEditingBrief(false);}});}}/>
      <View style={flowStyles.row}>
        <Button secondary compact label="Pick a file" disabled={busy} onPress={()=>void perform(upload)}/>
        {!!text&&<Button quiet compact label="Clear" disabled={busy} onPress={()=>{invalidate();setText('');setSelected(null);setError(null);}}/>}
      </View>
      <Disclosure label="Where’s it from?" detail={kind==='uploaded_text'?'A file':kind==='forwarded_brief'?'A forwarded brief':'An email'}>
        <View style={styles.spread}>
          <View style={flowStyles.row}>
            <Choice label="An email" selected={kind==='manual_email'} disabled={busy} onPress={()=>{if(kind==='manual_email')return;invalidate();setKind('manual_email');setName('Pasted email');}}/>
            <Choice label="A forwarded brief" selected={kind==='forwarded_brief'} disabled={busy} onPress={()=>{if(kind==='forwarded_brief')return;invalidate();setKind('forwarded_brief');setName('Forwarded brief');}}/>
          </View>
          <Text style={styles.dim}>Files can be .txt, .md or .eml, up to 180 KB. For a PDF, Word file or photo, paste the text.</Text>
        </View>
      </Disclosure>
      {loading&&<LoadingCard label="Getting your saved briefs"/>}
      {!loading&&<View style={{gap:4}}>
        <Text accessibilityRole="header" style={styles.h2}>Your briefs</Text>
        {Array.isArray(row?.data.campaigns)&&row.data.campaigns.length>campaigns.length&&<Text style={styles.error}>Some older briefs can’t be opened here. They’re still saved.</Text>}
        {!campaigns.length&&<Text style={styles.dim}>No briefs yet. Paste one to start.</Text>}
        {campaigns.map(c=><NavigationRow key={c.id} own icon="doc.text" label={c.fields.brand.value+' · '+c.fields.product.value} disabled={busy} onPress={()=>setSelected(c.id)}/>)}
      </View>}
      <Disclosure label="What this can’t do yet" detail="Live trends and Gmail"><View style={styles.spread}>
        <Text style={styles.dim}>There’s no live trend feed here yet. We wrote these ideas ourselves. They aren’t live trends or a guess at what goes viral.</Text>
        <Text style={styles.dim}>Gmail isn’t connected. Signing in with Google doesn’t let us read your email, and we haven’t read any.</Text>
        <Button quiet compact label="See example formats" onPress={()=>router.push('/formats')}/>
      </View></Disclosure>
    </>}
    {step===1&&analysis&&<>
      <Text style={styles.dim}>We only matched words in the text, so check everything. We haven’t checked who sent it. This doesn’t accept any deal.</Text>
      {analysis.warnings.map(w=><Text key={w} style={styles.dim}>{w}</Text>)}
      <View style={styles.spread}>
        <Text style={styles.kicker}>Which brand is this for?</Text>
        {!loading&&!brands.length&&<View style={{gap:10}}><Text style={styles.dim}>You haven’t added a brand yet. Add one, then pull down here to refresh.</Text><Button secondary compact label="Add a brand" disabled={busy} onPress={()=>router.push('/brands')}/></View>}
        <View style={flowStyles.row}>{brands.map(b=><Choice key={b.id} own label={b.name} selected={brandId===b.id} disabled={busy} onPress={()=>{setBrandId(b.id);setReviewed(false);}}/>)}</View>
      </View>
      {(Object.entries(fields) as [FieldKey,string][]).map(([key,label])=><View key={key} style={styles.spread}>
        <Text style={styles.kicker}>{label}</Text>
        <Field testID={'campaign-field-'+key} accessibilityLabel={'Campaign '+label} placeholder="not in the brief" multiline maxLength={4000} editable={!busy} value={values[key]||''} onChangeText={value=>{setValues(old=>({...old,[key]:value}));setReviewed(false);}}/>
        {analysis.ambiguous.includes(key)&&<Text style={styles.error}>The brief says two different things. Pick the right one.</Text>}
        {analysis.candidates[key].length>0&&<More label="Where we found it"><View style={styles.spread}>{analysis.candidates[key].map((candidate,i)=><Text own key={i} selectable style={styles.dim}>“{candidate.quote}” · characters {candidate.start}–{candidate.end}</Text>)}</View></More>}
      </View>)}
      <More label="How we read it"><View style={styles.spread}>
        <Text style={styles.dim}>{analysis.classifications.length?'Might be: '+analysis.classifications.map(c=>c.label).join(', '):'We couldn’t tell what kind of brief this is.'}</Text>
        <Text own selectable style={styles.mono}>{analysis.source.name} · SHA-256 {analysis.source.sha256}</Text>
      </View></More>
      <View>
        <Agree label="Reviewed campaign fields" disabled={busy} value={reviewed} onChange={setReviewed}>I reviewed every field, conflicts and missing conditions. This is brief review, not agreement acceptance.</Agree>
        <Agree label="Campaign storage consent" disabled={busy} value={consent} onChange={setConsent}>Save the reviewed fields and quoted evidence to my lynxr account.</Agree>
      </View>
      {!allowed&&<Text style={styles.dim}>Saving briefs isn’t available in this version. You can check it here. The brief hasn’t left your phone.</Text>}
      <Button label={busy?'Saving':'Save and see ideas'} busy={busy} disabled={busy||loading||!allowed||!reviewed||!consent||!brandId} onPress={()=>void perform(async()=>{
        const id=campaignId||randomUUID();setCampaignId(id);
        if(!reviewed||!consent)throw Error('Check the details and tick both boxes first.');
        const confirmed=await confirmCampaign(analysis,{id,ownerId:owner,brandId,values:values as Record<FieldKey,string>,reviewed,storageConsent:consent},new Date().toISOString(),sha256);
        if(!current())return;const saved=await api.campaignSave(confirmed,row?.updated_at??null);if(current()){setRow(saved);setSelected(id);}
      })}/>
    </>}
    {step===2&&campaign&&<>
      <View style={{gap:6}}><Text own style={styles.body}>{campaign.fields.brand.value} · {campaign.fields.product.value}</Text>
        <Text style={styles.dim}>{campaign.missing.length?'The brief didn’t say: '+campaign.missing.map(k=>fields[k]).join(', ')+'. ':''}Check each script against the brief yourself before you film.</Text></View>
      {ideas.map(idea=><View key={idea.id} style={{gap:8,paddingBottom:20,borderBottomWidth:1,borderBottomColor:styles.divider.backgroundColor}}>
        <Text style={styles.h2}>{idea.title}</Text><Text style={styles.body}>{idea.direction}</Text>
        {!!idea.mandatory&&<Text own style={styles.dim}><Text style={[styles.dim,{fontWeight:'600'}]}>must have </Text>{idea.mandatory}</Text>}
        {!!idea.prohibited&&<Text own style={styles.dim}><Text style={[styles.dim,{fontWeight:'600'}]}>avoid </Text>{idea.prohibited}</Text>}
        <More label="Why this order"><View style={styles.spread}><Text style={styles.dim}>{idea.rankBasis}</Text><Text style={styles.dim}>{idea.evidenceStatus}</Text></View></More>
        <Button secondary label="Use this idea" accessibilityLabel={'Use idea '+idea.title} disabled={busy||!allowed} onPress={()=>void perform(async()=>{
          const result=await api.campaignScript(campaign.id,idea.id,row?.updated_at??null);if(!current())return;setRow(result.row);await library.refresh();if(current())router.push({pathname:'/scripts/[id]',params:{id:result.id}});
        })}/>
      </View>)}
      <Text style={styles.dim}>These are templates we wrote, not ai scripts. Make them yours before you film.</Text>
    </>}
  </Screen>;
}
