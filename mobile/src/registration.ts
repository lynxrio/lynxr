import {emailValid,passwordMinLength,webRecoveryRedirect} from '../../shared/auth';

// The "last updated" dates of lynxr.io's privacy and terms pages, saved with each new account. When either page gets a new date, change it here;
// they are PRIVACY_VERSION and TERMS_VERSION in creator.js on main. They are acknowledgements, never authorization.
export const registrationPolicy={privacy:'2026-12-25',terms:'2026-12-25'} as const;
export const confirmationNotice='We sent a 6-digit code to your email. Enter it below to confirm your account. If you already have an account, sign in instead.';
// The only two things the sign-up check says for itself. Anything else it might send is never shown as it came.
const turnedAway=[
 [/temporary email addresses don['’]t work here/i,'Temporary email addresses don’t work here. Use your regular email.'],
 [/too many new accounts from this connection/i,'Too many new accounts from this connection. Try again later.'],
] as const;
/** What to say when the server turned a new account away, by email, Apple or Google. null: it was something else. */
export const signUpTurnedAway=(message:unknown)=>typeof message==='string'?turnedAway.find(([from])=>from.test(message))?.[1]??null:null;
export function registrationError(status:number,code:string,message:string){
 const away=signUpTurnedAway(message);if(away)return away;
 const text=code+' '+message;
 if(status===429||/rate|too many|for security purposes/i.test(text))return 'Too many attempts. Wait a minute before trying again.';
 if(/error sending .*e-?mail|email_send|smtp/i.test(text))return 'We couldn’t send the confirmation email. Try again later or contact hello@lynxr.io.';
 if(/weak_password|password.*(?:short|least|weak|characters)/i.test(text))return 'Choose a stronger password with at least 8 characters.';
 if(/email_address_invalid|valid email|invalid.*email/i.test(text))return 'Enter a valid email address.';
 if(/signup_disabled|signups? (?:are closed|not allowed)|seats are taken|no invite|invite code|database error saving new user/i.test(text))return 'Account creation is unavailable for this address right now. Contact hello@lynxr.io for help.';
 return 'Couldn’t complete account creation. Check your connection and try again.';
}
type Options={origin:string;key:string;email:string;request:typeof fetch};
async function send(options:Options,path:'signup'|'resend',body:object){
 const endpoint=new URL('/auth/v1/'+path,options.origin);
 endpoint.searchParams.set('redirect_to',webRecoveryRedirect);
 let response:Response;
 try {response=await options.request(endpoint.href,{method:'POST',redirect:'error',headers:{apikey:options.key,'Content-Type':'application/json'},body:JSON.stringify(body)});}
 catch {throw Error(registrationError(0,'',''));}
 const value=await response.json().catch(()=>null);
 if(!response.ok)throw Error(registrationError(response.status,value?.error_code??value?.code??'',value?.msg??value?.message??''));
 if(!value||typeof value!=='object')throw Error(registrationError(0,'',''));
 return value;
}
export async function registerAccount(options:Options&{password:string;agreed:boolean;adopt:(tokens:{access_token:string;refresh_token:string})=>Promise<void>}){
 if(!emailValid(options.email.trim()))throw Error('Enter a valid email address.');
 if(options.password.length<passwordMinLength)throw Error('Use at least 8 characters for your password.');
 if(!options.agreed)throw Error('Agree to the Terms and Privacy Policy to create your account.');
 const value=await send(options,'signup',{email:options.email.trim(),password:options.password,data:{consent:{...registrationPolicy,at:new Date().toISOString(),via:'password'}}});
 if(typeof value.access_token==='string'&&value.access_token&&typeof value.refresh_token==='string'&&value.refresh_token){
  try {await options.adopt({access_token:value.access_token,refresh_token:value.refresh_token});}
  catch {throw Error('Your account request succeeded, but we couldn’t save your session. Sign in to continue.');}
  return 'signed-in' as const;
 }
 // Includes Supabase's duplicate-account decoy; never inspect identities.
 return 'confirm' as const;
}
export async function resendConfirmation(options:Options){
 if(!emailValid(options.email.trim()))throw Error('Enter a valid email address.');
 await send(options,'resend',{type:'signup',email:options.email.trim()});
 return confirmationNotice;
}
export async function verifySignupCode(options:Options&{code:string;adopt:(tokens:{access_token:string;refresh_token:string})=>Promise<void>}){
 const email=options.email.trim(),token=options.code.replace(/\D/g,'');
 if(!emailValid(email))throw Error('Enter a valid email address.');
 if(!/^\d{6}$/.test(token))throw Error('Enter the 6-digit code from your email.');
 const endpoint=new URL('/auth/v1/verify',options.origin);
 let response:Response;
 try {response=await options.request(endpoint.href,{method:'POST',redirect:'error',headers:{apikey:options.key,'Content-Type':'application/json'},body:JSON.stringify({type:'signup',email,token})});}
 catch {throw Error('Couldn’t check that code. Check your connection and try again.');}
 const value=await response.json().catch(()=>null);
 if(!response.ok){
  if(response.status===429)throw Error('Too many attempts. Wait a minute before trying again.');
  throw Error('That code didn’t match or expired. Check your email or send a new code.');
 }
 if(!value||typeof value.access_token!=='string'||!value.access_token||typeof value.refresh_token!=='string'||!value.refresh_token){
  throw Error('Your email is confirmed — sign in to continue.');
 }
 try {await options.adopt({access_token:value.access_token,refresh_token:value.refresh_token});}
 catch {throw Error('Your email is confirmed, but we couldn’t save your session. Sign in to continue.');}
 return 'signed-in' as const;
}
