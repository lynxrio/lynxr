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
    <Text style={styles.h2}>Previous development recordings</Text>
    <Text style={styles.dim}>Keep your existing projects available in this account. Recovery makes a local copy; original files stay untouched on this iPhone. Nothing is uploaded.</Text>
    <ErrorText message={error}/>
    {count!==null?<Text accessibilityLiveRegion="polite" style={styles.body}>{count} projects recovered. Originals retained.</Text>:
      <Button label={busy?'Recovering local projects…':'Recover existing recordings'} disabled={busy} onPress={()=>{
        setBusy(true);setError(null);
        void setStudioOwner(session.user.id).then(()=>recoverPreviousWorkspace(client!,session.user.id,previous,email,
          (owner,old)=>studioNative.recoverLocalOwner(owner,old))).then(n=>{setCount(n);onRecovered();})
          .catch(e=>setError(e instanceof Error?e.message:'Recovery stopped. Original files retained.')).finally(()=>setBusy(false));
      }}/>}
  </View>;
}
