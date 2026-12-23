import {useEffect,useState} from 'react';
import {Linking} from 'react-native';
import {useRouter} from 'expo-router';
import {takeAuthLink} from '../../src/auth-link';
import {googleFlow} from '../../src/native-auth';
import {Button,ErrorText,Moment,Screen} from '../../src/ui';
export default function AuthCallback(){
 const router=useRouter();const [error,setError]=useState<string|null>(null);
 useEffect(()=>{let active=true;void(async()=>{
  const url=takeAuthLink()??await Linking.getInitialURL();
  if(!url||!googleFlow)throw Error('That sign-in link didn’t work. Start Google sign-in again.');
  const signedIn=await googleFlow.complete(url);
  if(active)router.replace(signedIn?'/':'/sign-in');
 })().catch(e=>{if(active)setError(e instanceof Error?e.message:'Couldn’t finish sign-in. Try again.');});return()=>{active=false;};},[router]);
 return <Screen contentStyle={{justifyContent:'center'}}>
  {!error&&<Moment title="Signing you in…"/>}
  {error&&<><Moment title="that sign-in didn’t work." mood="tired"/><ErrorText message={error}/><Button label="Back to sign in" onPress={()=>router.replace('/sign-in')}/></>}
 </Screen>;
}
