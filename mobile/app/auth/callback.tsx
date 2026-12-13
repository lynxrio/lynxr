import {useEffect,useState} from 'react';
import {Linking} from 'react-native';
import {useRouter} from 'expo-router';
import {takeAuthLink} from '../../src/auth-link';
import {googleFlow} from '../../src/native-auth';
import {Button,ErrorText,Screen,Text,styles} from '../../src/ui';
export default function AuthCallback(){
 const router=useRouter();const [error,setError]=useState<string|null>(null);
 useEffect(()=>{let active=true;void(async()=>{
  const url=takeAuthLink()??await Linking.getInitialURL();
  if(!url||!googleFlow)throw Error('This sign-in link is unavailable. Start Google sign-in again.');
  const signedIn=await googleFlow.complete(url);
  if(active)router.replace(signedIn?'/':'/sign-in');
 })().catch(e=>{if(active)setError(e instanceof Error?e.message:'Couldn’t finish sign-in. Try again.');});return()=>{active=false;};},[router]);
 return <Screen><Text style={styles.h1}>Google sign-in</Text><ErrorText message={error}/>
  {!error&&<Text style={styles.dim}>Completing secure sign-in…</Text>}
  {error&&<Button label="Return to sign-in" onPress={()=>router.replace('/sign-in')}/>}
 </Screen>;
}
