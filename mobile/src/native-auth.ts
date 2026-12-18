import * as WebBrowser from 'expo-web-browser';
import {requestPasswordReset,webRecoveryRedirect} from '../../shared/auth';
import {client,storage,backendUrl,publishableKey} from './native-client';
import {mobileTransport} from './client';
import {createGoogleFlow} from './google-auth';
WebBrowser.maybeCompleteAuthSession();
export const googleFlow=client?createGoogleFlow(client,backendUrl,storage):null;
export async function googleSignIn(){
 if(!googleFlow)throw Error('Sign-in is not configured.');
 return googleFlow.start((url,callback)=>WebBrowser.openAuthSessionAsync(url,callback));
}
export function sendPasswordReset(email:string){
 return requestPasswordReset({origin:backendUrl,key:publishableKey,email,redirectTo:webRecoveryRedirect,request:mobileTransport(backendUrl,fetch)});
}
