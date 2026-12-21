import type {AudioMix} from './model';
export function audioSettings(mix:AudioMix,original:string,start:string,end:string,volume:string):AudioMix {
 const number=(text:string)=>text.trim()!==''?Number(text):NaN;
 const voice=number(original),music=number(volume),a=number(start),b=number(end);
 if(!Number.isFinite(voice)||voice<0||voice>100)throw Error('Original audio volume must be 0–100%.');
 if(!mix.track)return {originalVolume:voice/100};
 if(!Number.isFinite(music)||music<0||music>100)throw Error('Imported audio volume must be 0–100%.');
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b-a<0.1||b>mix.track.duration)throw Error('Choose an audio trim of at least 0.1 seconds within the imported track.');
 return {originalVolume:voice/100,track:{...mix.track,trimStart:a,trimEnd:b,volume:music/100}};
}
