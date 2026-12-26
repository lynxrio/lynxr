import type { SupabaseClient } from '@supabase/supabase-js';
import { nativeGoogleRedirect,oauthError,providers } from '../../shared/auth';
import type { Database } from './contracts';
import { signUpTurnedAway } from './registration';
type Vault={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>;removeItem:(key:string)=>Promise<void>};
class FlowError extends Error {}
type BrowserResult={type:string;url?:string};
export function createGoogleFlow(client:SupabaseClient<Database>,origin:string,vault:Vault,now=Date.now) {
 const pendingKey='lynxr.oauth.pending.'+new URL(origin).hostname;
 let starting=false,exchanging:Promise<boolean>|null=null,activeCode:string|null=null;
 let completed:{code:string;uid:string;at:number}|null=null;
 async function session(){const result=await client.auth.getSession();if(result.error)throw new FlowError('Couldn’t read your secure session. Unlock the device and try again.');return result.data.session;}
 async function clear(flow:string){const current=await vault.getItem(pendingKey);if(current&&JSON.parse(current).flowId===flow)await vault.removeItem(pendingKey);}
 async function complete(raw:string):Promise<boolean> {
  let url:URL;try{url=new URL(raw);}catch{throw new FlowError('This sign-in link is invalid. Try Google sign-in again.');}
  const expected=new URL(nativeGoogleRedirect);
  if(url.protocol!==expected.protocol||url.hostname!==expected.hostname||url.pathname!==expected.pathname||url.port||url.username||url.password)
   throw new FlowError('This sign-in link is invalid. Try Google sign-in again.');
  const params=url.hash?new URLSearchParams(url.hash.slice(1)):url.searchParams;
  if(url.hash&&url.search||[...params.keys()].some(k=>!['code','error','error_code','error_description'].includes(k))||
   ['code','error','error_code','error_description'].some(k=>params.getAll(k).length>1))throw new FlowError('This sign-in link is invalid. Try Google sign-in again.');
  const candidate=params.get('code');
  if(!url.hash&&!params.has('error')&&!params.has('error_code')&&completed&&candidate===completed.code&&now()-completed.at>=0&&now()-completed.at<60000){
   if((await session())?.user.id===completed.uid)return true;
  }
  const stored=await vault.getItem(pendingKey);
  let pending:{flowId?:unknown;at?:unknown};try{pending=stored?JSON.parse(stored):{};}catch{pending={};}
  if(typeof pending.flowId!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(pending.flowId)||typeof pending.at!=='number'||now()-pending.at>15*60*1000||now()<pending.at)
   throw new FlowError('This sign-in request expired. Start Google sign-in again on this device.');
  const flowId=pending.flowId;
  const error=params.get('error_code')||params.get('error');
  if(error){await clear(flowId);const away=signUpTurnedAway(params.get('error_description'));if(away)throw new FlowError(away);const out=oauthError(error,params.get('error_description')||'');if(out.kind==='cancel')return false;throw new FlowError(out.message);}
  const code=params.get('code');
  if(url.hash||!code||code.length>2048||params.getAll('code').length!==1)throw new FlowError('This sign-in link is invalid. Try Google sign-in again.');
  if(exchanging){if(code===activeCode)return exchanging;throw new FlowError('A sign-in is already completing. Please wait.');}
  activeCode=code;
  exchanging=(async()=>{
   if(await session())throw new FlowError('An account is already signed in. Keep that session or sign out before changing accounts.');
   const result=await client.auth.exchangeCodeForSession(code,{flowId});
   if(result.error||!result.data.session||result.data.user?.is_anonymous)throw new FlowError(signUpTurnedAway(result.error?.message)??'Google sign-in could not finish. Start again, or use your email and password.');
   completed={code,uid:result.data.session.user.id,at:now()};
   return true;
  })().finally(async()=>{await clear(flowId);exchanging=null;activeCode=null;});
  return exchanging;
 }
 async function start(open:(url:string,callback:string)=>Promise<BrowserResult>) {
  if(starting||exchanging)throw new FlowError('A sign-in is already in progress.');
  if(!providers.google)throw new FlowError('Google sign-in is unavailable. Use your email and password.');
  starting=true;
  let flowId:string|null=null;
  try {
   if(await session())throw new FlowError('An account is already signed in.');
   const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:nativeGoogleRedirect,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}});
   if(error||!data.url||!data.flowId)throw new FlowError('Google sign-in is unavailable. Try again later.');
   flowId=data.flowId;
   const url=new URL(data.url);
   if(url.origin!==new URL(origin).origin||url.pathname!=='/auth/v1/authorize'||url.searchParams.get('provider')!=='google'||url.searchParams.get('redirect_to')!==nativeGoogleRedirect||url.searchParams.get('code_challenge_method')!=='s256'||!url.searchParams.get('code_challenge'))
    throw new FlowError('Secure Google sign-in is unavailable in this build. Use your email and password.');
   await vault.setItem(pendingKey,JSON.stringify({flowId,at:now()}));
   const result=await open(data.url,nativeGoogleRedirect);
   if(result.type!=='success'||!result.url){await clear(flowId);return false;}
   return await complete(result.url);
  }catch(error){if(flowId)await clear(flowId);throw error;}
  finally{starting=false;}
 }
 async function safe<T>(work:()=>Promise<T>){try{return await work();}catch(error){if(error instanceof FlowError)throw error;throw new FlowError('Couldn’t finish Google sign-in. Try again or use your email and password.');}}
 return {start:(open:Parameters<typeof start>[0])=>safe(()=>start(open)),complete:(raw:string)=>safe(()=>complete(raw))};
}
