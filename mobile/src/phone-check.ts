/**
 * Free scripts are counted per phone. The phone hands over two one-time tokens from Apple, one for our server to read with and one to write with, and only the server ever learns the answer.
 * They are made for one request and go nowhere else: they are never kept, shown or logged. Until the server part is on, nothing here changes anything.
 */
export type Hold='paused'|'phone_unchecked'|'phone_used'|'free_used';
const known:readonly string[]=['paused','phone_unchecked','phone_used','free_used'];
/** Why an account has no free scripts, when it isn't because it used them. A server without this, or with a reason this version doesn't know, is no hold. */
export function holdOf(allowance:unknown):Hold|null{
 const hold=allowance&&typeof allowance==='object'?(allowance as {hold?:unknown}).hold:null;
 return typeof hold==='string'&&known.includes(hold)?hold as Hold:null;
}
export const holdMessage:Record<Hold,string>={
 paused:'Your account is paused. Email hello@lynxr.io.',
 phone_unchecked:'Couldn’t check this phone. Check your connection and try again.',
 phone_used:'Your free scripts were already used on this phone or with this email.',
 free_used:'Your free scripts were already used on this phone or with this email.',
};
/** A script that was not asked for because of a hold. */
export class HeldError extends Error{constructor(readonly hold:Hold){super(holdMessage[hold]);}}
/** Pro is the way on from these. It is not for a paused account, or for a phone that just needs another try. */
export const proHelps=(hold:Hold|null)=>hold==='phone_used'||hold==='free_used';

export type Answer={status:number;body:unknown};
export type Parts={
 /** Asks the function as this account. Throws when it can't be reached, or when someone else is signed in by now. */
 ask:(owner:string,body:{token?:string;token2?:string})=>Promise<Answer>;
 /** A new one each time. null: this phone can't make one. */
 token:()=>Promise<string|null>;
 settled:{get:(owner:string)=>Promise<boolean>;set:(owner:string)=>Promise<void>};
 allowance:(owner:string)=>Promise<unknown>;
};
const stateOf=(a:Answer)=>a.status===200&&a.body&&typeof a.body==='object'?(a.body as {state?:unknown}).state:null;
const badToken=(a:Answer)=>{const b=a.body as {error?:unknown;code?:unknown}|null;return a.status===400&&!!b&&typeof b==='object'&&(b.error==='bad_token'||b.code==='bad_token');};
export function phoneCheck(parts:Parts,patience=15000){
 const running=new Map<string,Promise<boolean>>();
 async function look(owner:string,again:boolean):Promise<boolean>{
  try{
   if(!again&&await parts.settled.get(owner).catch(()=>false))return true;
   let answer=await parts.ask(owner,{});
   for(let tries=0;tries<2&&(stateOf(answer)==='needed'||tries>0&&badToken(answer));tries++){
    // Apple takes each token once, so the two are made one after the other and must differ.
    const token=await parts.token(),token2=token&&await parts.token();if(!token||!token2||token===token2)return false;
    answer=await parts.ask(owner,{token,token2});
   }
   const state=stateOf(answer);
   if(state!=='fresh'&&state!=='used')return false;
   await parts.settled.set(owner).catch(()=>{});
   return true;
  }catch{return false;}
 }
 /** True once the server has its answer for this account. One at a time for each account. `again`: ask even if it was settled before. */
 function check(owner:string,again=false):Promise<boolean>{
  const now=running.get(owner);if(now)return now;
  const next=look(owner,again).finally(()=>{running.delete(owner);});
  running.set(owner,next);return next;
 }
 const inTime=<T>(work:Promise<T>,late:T)=>{let timer:ReturnType<typeof setTimeout>;return Promise.race([work,new Promise<T>(done=>{timer=setTimeout(()=>done(late),patience);})]).finally(()=>clearTimeout(timer));};
 const read=(owner:string)=>inTime(parts.allowance(owner).then(holdOf),null as Hold|null).catch(()=>null);
 /** What stands in the way of a new script, after giving an unchecked phone its check. When the allowance can't be read it is nothing: the server still decides. */
 async function hold(owner:string):Promise<Hold|null>{
  const first=await read(owner);
  if(first!=='phone_unchecked')return first;
  return await inTime(check(owner,true),false)?read(owner):first;
 }
 return {check,hold,async clear(owner:string){const why=await hold(owner);if(why)throw new HeldError(why);}};
}
