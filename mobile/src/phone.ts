import AsyncStorage from '@react-native-async-storage/async-storage';
import {studioNative} from '../modules/lynxr-studio';
import {client} from './native-client';
import {phoneCheck} from './phone-check';

const key=(owner:string)=>'lynxr.phone.settled.'+owner;
async function asOwner(owner:string){
 const {data,error}=await client!.auth.getSession();
 if(error||!data.session||data.session.user.is_anonymous||data.session.user.id!==owner)throw Error('Your account changed. Sign in again.');
}
export const phone=phoneCheck({
 ask:async(owner,body)=>{
  await asOwner(owner);
  const {data,error,response}=await client!.functions.invoke('phone-check',{body});
  await asOwner(owner);
  if(!response)throw Error('The phone check didn’t answer.');
  return {status:response.status,body:error?await response.json().catch(()=>null):data};
 },
 // An app build without the native half, and the simulator, simply can't be checked.
 token:async()=>typeof studioNative?.phoneToken==='function'?await studioNative.phoneToken():null,
 settled:{get:async owner=>await AsyncStorage.getItem(key(owner))==='1',set:owner=>AsyncStorage.setItem(key(owner),'1')},
 allowance:async owner=>{await asOwner(owner);const {data,error}=await client!.rpc('my_allowance');await asOwner(owner);if(error)throw Error('Plan information is unavailable.');return data;},
});
