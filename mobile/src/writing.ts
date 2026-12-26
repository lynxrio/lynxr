/** The wait while a script is written: what he does at each second, and when it is over. Everything he moves by is a plain function of time, so it can be checked without a phone. */
export type Status='queued'|'running'|'done'|'error'|undefined;
/** `on`: it is being written while they look. `out`: it is done and he prints it. `over`: the script page. */
export type Watch='new'|'on'|'out'|'over';
/** One that was already done, or got done while they were `away`, goes straight to the script. So does one with nothing in it to print. */
export function follow(was:Watch,status:Status|string,away:boolean,rows:number):Watch{
 if(status==='queued'||status==='running')return 'on';
 if(status!=='done')return status===undefined?was:'over';
 return was==='out'||was==='on'&&!away&&rows>0?'out':'over';
}
/** Scripts someone is looking at while they are written. He makes the moment for those himself, so nothing else should. */
export const looking=new Set<string>();

export type Row={label:string|null;line:string};
const short:Record<string,string>={'call to action':'cta','what they say':'they say','what’s on screen':'on screen'};
/** A whole video's words can come as one block. On the paper they are sentences. */
const sentences=(l:string)=>l.length<=110?[l]:(l.match(/.+?(?:[.!?…]+["”’']?(?=\s|$)|$)/g)??[l]).map(s=>s.trim()).filter(Boolean);
/** The first four things on the paper, word for word: one line from each part, or more from the first ones when there are fewer than four. */
export function rowsOf(sections:readonly {title:string;lines:readonly string[]}[]):Row[]{
 const parts=sections.map(s=>({label:s.title.split(' · ')[0]!.toLowerCase(),lines:s.lines.map(l=>l.replace(/^(Do|On screen|Text): /,'').trim()).filter(Boolean).flatMap(sentences)})).filter(p=>p.lines.length).slice(0,4),take=parts.map(()=>1);
 for(let left=4-parts.length;left>0;left--){const i=parts.findIndex((p,n)=>p.lines.length>take[n]!);if(i<0)break;take[i]!++;}
 return parts.flatMap((p,i)=>p.lines.slice(0,take[i]).map((line,n)=>({label:n?null:short[p.label]??p.label,line})));
}

const cl=(k:number)=>Math.max(0,Math.min(1,k)),seg=(t:number,a:number,b:number)=>cl((t-a)/(b-a)),mix=(a:number,b:number,k:number)=>a+(b-a)*k;
const out=(k:number)=>1-(1-k)**3,inn=(k:number)=>k*k*k;
/** Lands a little past where it stops. */
export const back=(k:number)=>{const s=1.9,o=k-1;return o*o*((s+1)*o+s)+1;};
const wob=(t:number,at:number,by:number,fast:number,calm:number)=>t<at?0:Math.sin((t-at)*fast)*Math.exp(-(t-at)*calm)*by;

/** Seconds. The video falls at `fall`, he has it in his mouth from `bite`, and is himself again by `full`. */
export const eat={fall:2.4,bite:2.9,lets:5.48,full:5.8} as const;
export function video(t:number){
 const k=seg(t,eat.fall,eat.bite),up=back(seg(t,0.15,0.6));
 return {y:mix(116,376,inn(k)),wide:up*mix(1,0.2,inn(k)),tall:up*mix(1,0.32,inn(k)),turn:0.35*k,seen:t<0.15||k>=1?0:1};
}
/** How wide and tall he is, 1 being himself. `clip`: something else is doing the chewing, so he only takes the hit. */
export function bite(t:number,clip:boolean):{wide:number;tall:number}{
 if(clip){const hit=wob(t,eat.bite+0.05,0.1,16,5),lean=t<eat.bite?seg(t,eat.bite-0.16,eat.bite)*0.07:0,home=wob(t,eat.full,0.13,16,6);return {wide:1+hit-lean+home,tall:1-hit+lean-home};}
 const on=seg(t,eat.bite,eat.bite+0.15)*(1-seg(t,eat.full-0.3,eat.full)),jaw=Math.sin((t-eat.bite)*13)*0.07*on;
 return {wide:1+wob(t,eat.bite,0.3,16,5)+jaw,tall:1-wob(t,eat.bite,0.24,16,5)-jaw};
}

/** How big the words on the paper can be, largest first, and how tall it can get. */
export const sizes=[17,15,13.5,12] as const,tallest=300;
export type Fit={size:number;rows:number};
/** The words did not fit: smaller ones, then fewer whole lines. Never half a line. Null when they fit, or there is nothing left to give. */
export function tighter(fit:Fit,tall:number):Fit|null{
 if(tall<=tallest)return null;
 return fit.size<sizes.length-1?{...fit,size:fit.size+1}:fit.rows>1?{...fit,rows:fit.rows-1}:null;
}

/** Seconds since he started printing. */
export const print={slot:0.3,feeds:0.8,kicks:9,each:0.5,ready:5.6,shut:6.1,turns:6.2,ends:8.6} as const;
const fed=(q:number)=>(q-print.feeds)/print.each;
/** He takes a small hit each time a bit more paper comes out. */
export function kick(q:number){const p=fed(q);return p<=0||p>=print.kicks?0:Math.exp(-(p-Math.floor(p))*5);}
/** `tall`: how tall this one is. It ends up in the same place above him however tall it is. */
export function paper(q:number,tall=276){
 const p=fed(q),whole=Math.floor(p),feed=p<=0?0:cl((whole+out(cl((p-whole)*2.4)))/print.kicks),free=seg(q,print.ready,print.ready+0.35);
 return {y:404-feed*(tall+6)-out(free)*116,turn:-0.02*back(free),slot:out(seg(q,print.slot,print.feeds))*(1-seg(q,print.shut,print.shut+0.3)),seen:feed>0?1:0};
}
export const hop=(q:number)=>-Math.abs(Math.sin(seg(q,print.ready+0.05,print.ready+0.85)*Math.PI*2))*20*(1-seg(q,print.ready+0.05,print.ready+1));

/** A plain function of time as something an animation can follow. */
export function track(of:(t:number)=>number,long:number,each=1/30){
 const steps=Math.ceil(long/each),inputRange=Array.from({length:steps+1},(_,i)=>long*i/steps);
 return {inputRange,outputRange:inputRange.map(of)};
}
/** Milliseconds: when what it says under him changes while the script is still being written. */
export const says=[{at:0,say:'watching the video'},{at:2700,say:'chewing on it'},{at:20000,say:'writing your script'}] as const;
