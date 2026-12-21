import {useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import Constants from 'expo-constants';
import {randomUUID} from 'expo-crypto';
import {feedbackEnvelope,type FeedbackInput} from '../../shared/product';
import {client} from './native-client';
import {Button,Disclosure,ErrorText,Field,Text,ToggleRow,styles} from './ui';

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
      if(authError||data.user?.id!==owner)throw Error('Account changed. Reopen feedback.');
      const result=await client.from('lynxr_feedback').insert({id:id.current,creator_id:owner,email:'',kind:category==='bug'?'broken':'idea',message:JSON.stringify(envelope),page:context?stage:''});
      if(!live.current)return;
      const current=await client.auth.getUser();
      if(!live.current)return;
      if(current.error||current.data.user?.id!==owner)throw Error('Account changed. Reopen feedback.');
      if(result.error)throw Error('Could not confirm delivery. Your text is retained. Retry uses the same report identifier.');
      setSent(true);setMessage('');setConsent(false);
    } catch(e) {if(live.current)setError(e instanceof Error?e.message:'Feedback unavailable. Your text is retained.');}
    finally {if(live.current)setBusy(false);}
  }
  return <Disclosure label="Feedback" detail="Rate a script, suggest a correction or report a problem">
    <View style={styles.spread}>
      <Text style={styles.dim}>Sent only to Lynxr support. Do not include passwords, card numbers, private media or confidential client details. Feedback is not automatically used for training.</Text>
      {(['rating','correction','bug','request','general','billing','account'] as const).map(c=><Button key={c} compact secondary disabled={busy||sent} label={(category===c?'✓ ':'')+({rating:'Generation rating',correction:'Suggest a correction',bug:'Report a bug',request:'Feature request',general:'General feedback',billing:'Billing issue',account:'Account issue'}[c])} onPress={()=>setCategory(c)}/>)}
      {category==='rating'&&<View style={styles.bar}>{[1,2,3,4,5].map(n=><Button key={n} compact secondary disabled={busy||sent} label={`${rating===n?'✓ ':''}${n}`} accessibilityLabel={`Rate generation ${n} out of 5`} onPress={()=>setRating(n)}/>)}</View>}
      <Field accessibilityLabel="Feedback message or correction" multiline maxLength={2000} editable={!busy&&!sent} value={message} onChangeText={setMessage}/>
      <ToggleRow label="Include technical context" detail={`App/build, ${stage} stage${generationId?', generation identifier':''}. ${modelVersion?'Reported model version.':'Model version is unavailable in this record.'} No script, transcript, URL or recording attached.`} value={context} disabled={busy||sent} onValueChange={setContext}/>
      <ToggleRow label="I agree to send this feedback to Lynxr support" value={consent} disabled={busy||sent} onValueChange={setConsent}/>
      <ErrorText message={error}/>
      {sent?<Text accessibilityLiveRegion="polite" style={styles.body}>Feedback received.</Text>:<Button label="Send feedback" busy={busy} disabled={!client||!consent||!message.trim()||category==='rating'&&!rating} onPress={()=>void send()}/>}
    </View>
  </Disclosure>;
}
