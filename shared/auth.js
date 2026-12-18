/* Web/native Auth policy. Network is injected; no credentials or storage at module scope. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.LynxrAuth=factory();})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const providers=Object.freeze({google:true,apple:false});
 const passwordMinLength=8;
 const nativeGoogleRedirect='lynxr-mobile://auth/callback';
 const webRecoveryRedirect='https://lynxr.io/';
 const resetSentMessage='If that address has an account, a reset link is on its way. Open it to choose a new password.';
 const emailValid=s=>typeof s==='string'&&/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(s);
 function resetError(status,message){
  if(status===429||/rate|too many|for security purposes/i.test(message||''))return 'Too many attempts — wait a minute and try again.';
  if(/error sending .*e-?mail|email_send|smtp/i.test(message||''))return 'We couldn’t send the reset email. Please try again later or contact support.';
  return 'Couldn’t send the reset link. Check your connection and try again.';
 }
 function oauthError(code,message){
  const text=(code||'')+' '+(message||'');
  if(/access_denied|user_cancell?ed|consent_required|login_required/i.test(text))return {kind:'cancel',message:''};
  if(/bad_gateway|502|503|504|timeout|temporarily unavailable|provider is not enabled|validation_failed/i.test(text))return {kind:'unavailable',message:'That sign-in service didn’t answer. Try again in a moment, or use your email and password.'};
  return {kind:'unknown',message:'Couldn’t finish Google sign-in. Try again or use your email and password.'};
 }
 async function requestPasswordReset({origin,key,email,redirectTo,request}){
  const address=(email||'').trim();
  if(!emailValid(address))throw Error('Enter a valid email address first.');
  const backend=new URL(origin),back=new URL(redirectTo);
  const loopback=u=>['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if(backend.username||backend.password||backend.search||backend.hash||backend.pathname!=='/'||
   backend.protocol!=='https:'&&!(backend.protocol==='http:'&&loopback(backend))||
   back.username||back.password||back.hash||
   !(back.protocol==='https:'&&['lynxr.io','www.lynxr.io'].includes(back.hostname)&&!back.port||loopback(backend)&&loopback(back)&&back.protocol==='http:'))throw Error('Password recovery is not configured for this environment.');
  const url=new URL('/auth/v1/recover',backend);url.searchParams.set('redirect_to',back.href);
  let response;
  try {response=await request(url.href,{method:'POST',redirect:'error',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:address})});}
  catch {throw Error(resetError(0,''));}
  if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(resetError(response.status,body.msg||body.message||body.error_code||''));}
  return resetSentMessage;
 }
 return Object.freeze({providers,passwordMinLength,nativeGoogleRedirect,webRecoveryRedirect,resetSentMessage,emailValid,resetError,oauthError,requestPasswordReset});
});
