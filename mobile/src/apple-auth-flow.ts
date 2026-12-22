/** Native credential exchange. Tokens and nonces remain in memory. */
export function appleFlow(deps:{available:()=>Promise<boolean>;random:()=>string;hash:(nonce:string)=>Promise<string>;credential:(nonce:string,state:string)=>Promise<{identityToken:string|null;state:string|null}>;exchange:(token:string,nonce:string)=>Promise<void>;current:()=>Promise<string|null>}){
 let busy=false;
 return async()=>{
  if(busy)throw Error('Sign-in is already in progress.');busy=true;
  try{
   if(await deps.current())throw Error('Sign out before choosing a different account.');
   if(!await deps.available())throw Error('Apple sign-in is unavailable right now. Try again later.');
   const nonce=deps.random(),state=deps.random(),credential=await deps.credential(await deps.hash(nonce),state);
   if(!credential.identityToken||credential.state!==state)throw Error('Apple sign-in could not be verified. Try again.');
   if(await deps.current())throw Error('Your account changed during sign-in.');
   await deps.exchange(credential.identityToken,nonce);return true;
  }catch(e){if((e as {code?:string})?.code==='ERR_REQUEST_CANCELED')return false;throw e;}
  finally{busy=false;}
 };
}
