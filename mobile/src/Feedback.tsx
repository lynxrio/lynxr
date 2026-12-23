import {useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import Constants from 'expo-constants';
import {randomUUID} from 'expo-crypto';
import {feedbackEnvelope,type FeedbackInput} from '../../shared/product';
import {client} from './native-client';
import {Button,Disclosure,ErrorText,Field,Text,ToggleRow,styles} from './ui';
import {Agree,Choice,flowStyles} from './redesign/ui';

/** Explicit support submission. No automatic media, script, transcript or email attachment. */
export function Feedback({owner,generationId,modelVersion,stage='settings'}:{owner:string;generationId?:string;modelVersion?:string;stage?:string}) {
  const [category,setCategory]=useState<FeedbackInput['category']>('bug');
  const [message,setMessage]=useState(''),[rating,setRating]=useState(0);
  const [consent,setConsent]=useState(false),[context,setContext]=useState(false);
  const [busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState<string|null>(null);
  const id=useRef(randomUUID()),live=useRef(true);
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  async function send() {
    if(busy||sent||!client)return;
    setBusy(true);setError(null);
    try {
      const envelope=feedbackEnvelope({category,message,rating,consent,includeContext:context,context:{stage,platform:'ios',generationId,modelVersion,
        appVersion:Constants.nativeAppVersion??Constants.expoConfig?.version??'unknown',build:Constants.nativeBuildVersion??Constants.expoConfig?.ios?.buildNumber??'unknown'}});
      const {data,error:authError}=await client.auth.getUser();
      if(!live.current)return;
      if(authError||data.user?.id!==owner)throw Error('You switched accounts. Open this again.');
      const result=await client.from('lynxr_feedback').insert({id:id.current,creator_id:owner,email:'',kind:category==='bug'?'broken':'idea',message:JSON.stringify(envelope),page:context?stage:''});
      if(!live.current)return;
      const current=await client.auth.getUser();
      if(!live.current)return;
      if(current.error||current.data.user?.id!==owner)throw Error('You switched accounts. Open this again.');
      if(result.error)throw Error('We couldn’t tell if that sent. Your words are still here. Try again, it won’t send twice.');
      setSent(true);setMessage('');setConsent(false);
    } catch(e) {if(live.current)setError(e instanceof Error?e.message:'That didn’t send. Your words are still here, so try again.');}
    finally {if(live.current)setBusy(false);}
  }
  return <Disclosure label="Tell us something" detail={generationId?'Rate this script or tell us what to fix':'Something broken, or something you want'}>
    <View style={{gap:14,paddingBottom:12}}>
      <View style={flowStyles.row}>{(['rating','correction','bug','request','general','billing','account'] as const).map(c=><Choice key={c} disabled={busy||sent} selected={category===c} label={({rating:'Rate a script',correction:'Fix a script',bug:'Something broke',request:'An idea',general:'Anything else',billing:'Billing',account:'My account'}[c])} onPress={()=>setCategory(c)}/>)}</View>
      {category==='rating'&&<View style={flowStyles.row}>{[1,2,3,4,5].map(n=><Choice key={n} disabled={busy||sent} selected={rating===n} label={`${n}`} onPress={()=>setRating(n)}/>)}<Text style={styles.dim}>5 is great</Text></View>}
      <Field accessibilityLabel="Your message" placeholder="what’s up?" multiline maxLength={2000} editable={!busy&&!sent} value={message} onChangeText={setMessage} style={{minHeight:110,textAlignVertical:'top'}}/>
      <ToggleRow label="Send app details too" detail={`App version and the ${stage} screen${generationId?', plus which script this is':''}${modelVersion?' and which AI wrote it':''}. Never your script, links or recordings.`} value={context} disabled={busy||sent} onValueChange={setContext}/>
      <Text own style={styles.dim}>This goes only to lynxr support. Don’t include passwords, card numbers, private media or confidential client details. Feedback is not automatically used for training.</Text>
      <Agree label="I agree to send this feedback to lynxr support" value={consent} disabled={busy||sent} onChange={setConsent}>I agree to send this feedback to lynxr support.</Agree>
      <ErrorText message={error}/>
      {sent?<Text accessibilityLiveRegion="polite" style={styles.body}>Got it. Thank you.</Text>:<Button secondary label="Send it" busy={busy} disabled={!client||!consent||!message.trim()||category==='rating'&&!rating} onPress={()=>void send()}/>}
    </View>
  </Disclosure>;
}
