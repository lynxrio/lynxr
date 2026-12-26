import {useEffect,useState} from 'react';
import {View,Platform,AppState} from 'react-native';
import * as Apple from 'expo-apple-authentication';
import {randomUUID,digestStringAsync,CryptoDigestAlgorithm} from 'expo-crypto';
import {client,storage,backendUrl,publishableKey} from './native-client';
import {appleFlow} from './apple-auth-flow';
import {signUpTurnedAway} from './registration';
export async function appleAvailable(){
 if(Platform.OS!=='ios'||!await Apple.isAvailableAsync())return false;
 try{const r=await fetch(backendUrl+'/auth/v1/settings',{headers:{apikey:publishableKey},redirect:'error'});return r.ok&&(await r.json()).external?.apple===true;}catch{return false;}
}
export const appleSignIn=appleFlow({available:appleAvailable,random:randomUUID,hash:n=>digestStringAsync(CryptoDigestAlgorithm.SHA256,n),
 credential:async(nonce,state)=>Apple.signInAsync({nonce,state,requestedScopes:[Apple.AppleAuthenticationScope.EMAIL]}),
 current:async()=>{if(!client)throw Error('Sign-in is not configured.');const r=await client.auth.getSession();if(r.error)throw Error('Couldn’t check your session.');return r.data.session?.user.id??null;},
 exchange:async(token,nonce)=>{storage.clearIssue();const r=await client!.auth.signInWithIdToken({provider:'apple',token,nonce});if(r.error)throw Error(signUpTurnedAway(r.error.message)??'Couldn’t complete Apple sign-in. Try again.');if(storage.hasIssue())throw Error('Couldn’t save a secure session. Unlock your device and try again.');},
});
export function AppleSignInButton({busy,onPress}:{busy:boolean;onPress:()=>void}){
 const [available,setAvailable]=useState(false);
 useEffect(()=>{let alive=true;const check=()=>void appleAvailable().then(v=>{if(alive)setAvailable(v);});check();const listener=AppState.addEventListener('change',s=>{if(s==='active')check();});return()=>{alive=false;listener.remove();};},[]);
 if(!available)return null;
 return <View accessibilityState={{disabled:busy}} pointerEvents={busy?'none':'auto'} style={{opacity:busy?.5:1}}><Apple.AppleAuthenticationButton accessibilityLabel="Continue with Apple" buttonType={Apple.AppleAuthenticationButtonType.CONTINUE} buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE_OUTLINE} cornerRadius={26} style={{height:52,width:'100%'}} onPress={onPress}/></View>;
}
