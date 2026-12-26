import {extractBatchVideoUrls} from './batch-links';
/** What someone put in the box: one video to copy, a few of them, words to read out, or a link that isn't a video. */
export type Pasted={kind:'video';url:string}|{kind:'videos'}|{kind:'words'}|{kind:'link'};
const link=/^(https?:\/\/|www\.)\S+|^\S*\b(tiktok|instagram|youtube|facebook|snapchat)\.com\/\S*|^youtu\.be\/\S+/i;
/** A link comes with a few words around it when it was shared from another app. More than this and the link is only part of a script. */
const around=12;
export function whatPasted(text:string):Pasted{
 const parts=text.trim().split(/\s+/),links=parts.filter(p=>link.test(p)).length,{urls}=extractBatchVideoUrls(text);
 if(!links&&!urls.length||parts.length-Math.max(links,urls.length)>=around*Math.max(links,1))return {kind:'words'};
 return urls.length>1?{kind:'videos'}:urls.length?{kind:'video',url:urls[0]!}:{kind:'link'};
}
