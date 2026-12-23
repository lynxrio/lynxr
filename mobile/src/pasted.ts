import AsyncStorage from '@react-native-async-storage/async-storage';
import {extractBatchVideoUrls} from './batch-links';
/** What to say when there is no video in what they copied. */
export const noVideo='That’s not a video link. In tiktok or instagram, tap share, then copy link.';
/** The first video link in whatever was copied, share text included. */
export const pastedVideo=(text:string|null|undefined)=>extractBatchVideoUrls(text??'',1).urls[0]??null;
/** "tiktok" and who made it, when the link says so. */
export function linkName(url:string){
 const {hostname,pathname}=new URL(url),who=pathname.match(/^\/(@[\w.-]+)\//)?.[1];
 return {from:hostname.includes('tiktok')?'tiktok' as const:'instagram' as const,who:who??null,short:url.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'')};
}
// Who the last script was for, so it is already filled in next time.
const place=(owner:string)=>`lynxr.last-brand.${owner}`;
export const lastBrand=(owner:string)=>AsyncStorage.getItem(place(owner)).catch(()=>null);
export const keepBrand=(owner:string,brand:string)=>AsyncStorage.setItem(place(owner),brand).catch(()=>{});
