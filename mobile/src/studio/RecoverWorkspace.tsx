import { useState } from 'react';
import { View } from 'react-native';
import { studioNative } from '../../modules/lynxr-studio';
import { useSession } from '../auth';
import { client } from '../native-client';
import { Button,ErrorText,Text,styles } from '../ui';
import { recoverPreviousWorkspace } from './recovery';
import { setStudioOwner } from './service';

export function RecoverWorkspace({onRecovered}:{onRecovered:()=>void}) {
  const session=useSession()!;
  const previous=process.env.EXPO_PUBLIC_RECOVERY_OWNER;
  const email=process.env.EXPO_PUBLIC_RECOVERY_EMAIL;
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[count,setCount]=useState<number|null>(null);
  if(!previous||!email||session.user.email?.toLowerCase()!==email.toLowerCase())return null;
  return <View style={styles.card}>
    <Text style={styles.h2}>Your older recordings</Text>
    <Text style={styles.dim}>Bring your older projects into this account. We make a copy on this iPhone, leave the originals alone and upload nothing.</Text>
    <ErrorText message={error}/>
    {count!==null?<Text accessibilityLiveRegion="polite" style={styles.body}>{count} projects are back. The originals are still there.</Text>:
      <Button secondary label={busy?'Bringing them back…':'Bring them back'} disabled={busy} onPress={()=>{
        setBusy(true);setError(null);
        void setStudioOwner(session.user.id).then(()=>recoverPreviousWorkspace(client!,session.user.id,previous,email,
          (owner,old)=>studioNative.recoverLocalOwner(owner,old))).then(n=>{setCount(n);onRecovered();})
          .catch(e=>setError(e instanceof Error?e.message:'That stopped partway. Your original files are safe.')).finally(()=>setBusy(false));
      }}/>}
  </View>;
}
