import {near,normalizeWord} from './follow';
import {clipLength,place,shortest,type Clip,type Edit} from './timeline';
import type {RollWord,Shot} from './model';
import {offScript} from './roll';
import type {SpeechCue} from './speech';
// The first cut, made for them: pauses, ums and earlier tries of the same line come out, and captions go on.
// It only listens for words, so it runs on the phone and costs nothing, and it is one step to undo.
const FILLERS=new Set('um umm uh uhh uhm er erm hmm mm mhm'.split(' '));
/** A pause shorter than this is how people talk. */
const breath=0.45,before=0.1,after=0.18,round=(n:number)=>Math.round(n*1000)/1000;
type Word=RollWord&{key:string;clip:number;n:number;/** The recording it was read from a script in. */read?:string};
/** Heard words as short lines, a few words each, broken where they paused. */
export function group(words:{text:string;start:number;end:number}[]):SpeechCue[]{
 const out:SpeechCue[]=[];for(const w of words){const last=out.at(-1);if(last&&w.start-last.end<0.5&&w.end-last.start<=2.5&&last.text.split(' ').length<6)out[out.length-1]={...last,end:w.end,text:`${last.text} ${w.text}`};else out.push({start:w.start,end:w.end,text:w.text});}return out;
}
/** How many words from the start of one try are said again at the start of the next, letting one be missed. */
function again(a:Word[],b:Word[]):number{
 let i=0,j=0,same=0,off=0;
 while(i<a.length&&j<b.length){
  if(a[i]!.key===b[j]!.key){same++;i++;j++;continue;}
  if(++off>1)break;
  if(a[i+1]?.key===b[j]!.key)i++;else if(a[i]!.key===b[j+1]?.key)j++;
  // A word heard slightly wrong is the same word. A different one, as in "step one" and "step two", is another line.
  else if(near(a[i]!.key,b[j]!.key)){i++;j++;}else break;
 }
 return same;
}
/** The words to leave out: ums, a start they stopped and said over, and a line they said again right after. The last try is the one that stays. */
function dropped(words:Word[],off:Set<Word>):Set<Word>{
 const out=new Set(words.filter(w=>off.has(w)||!w.read&&FILLERS.has(w.key))),same_=(a:Word,b:Word)=>!!a.read&&a.read===b.read,said=words.filter(w=>!out.has(w));
 for(let i=0;i<said.length;i++)for(let n=8;n>=3;n--){
  if(i+2*n>said.length||said[i]!.clip!==said[i+2*n-1]!.clip||same_(said[i]!,said[i+n]!))continue;
  if(said.slice(i,i+n).every((w,k)=>w.key===said[i+n+k]!.key)){said.slice(i,i+n).forEach(w=>out.add(w));i+=n-1;break;}
 }
 const tries:Word[][]=[];
 for(const w of said){if(out.has(w))continue;const last=tries.at(-1),prev=last?.at(-1);if(!prev||prev.clip!==w.clip||w.start-prev.end>=0.6||/[.!?…]$/.test(prev.text))tries.push([w]);else last!.push(w);}
 tries.forEach((a,i)=>{
  if(a.length<3)return;
  // Only what comes soon after: a line that comes back at the end of a video is meant to.
  // Two lines of a script can sound alike, and the script already says which tries to keep.
  for(const b of tries.slice(i+1,i+4)){if(same_(a[0]!,b[0]!))continue;const same=again(a,b);if(same>=3&&same>=a.length*0.75&&b.length>=a.length*0.75){a.forEach(w=>out.add(w));return;}}
 });
 return out;
}
export type AutoEdit={edit:Edit;/** Seconds taken out. */saved:number;/** Whether captions went on. */captioned:boolean;/** Whether something they said wasn't in the script and came out. */off:boolean;changed:boolean};
const spoken=(ws:Word[])=>ws.reduce((n,w)=>n+w.end-w.start,0);
/** Null when no one says anything in any of it. Videos without talking in them are left whole. */
export function autoEdit(e:Edit,heard:Record<string,RollWord[]>,uuid:()=>string,/** Captions already written with the script's own words. */scripted:Record<string,SpeechCue[]>={},/** The lines each recording was meant to say. What they said besides that comes out. */lines:Record<string,Shot[]>={}):AutoEdit|null{
 const words:Word[]=e.clips.flatMap((c,clip)=>c.reversed?[]:(heard[c.takeId]??[]).filter(w=>w.end>c.start+0.02&&w.start<c.end-0.02&&normalizeWord(w.text)).sort((a,b)=>a.start-b.start)
  .map((w,n)=>({...w,start:Math.max(w.start,c.start),end:Math.min(w.end,c.end),key:normalizeWord(w.text),clip,n})));
 if(!words.length)return null;
 const off=new Set<Word>();let spare=false;
 for(const id of new Set(e.clips.map(c=>c.takeId))){
  if(!lines[id]?.length)continue;const mine=words.filter(w=>e.clips[w.clip]!.takeId===id),drop=offScript(lines[id]!,mine);if(!drop)continue;
  mine.forEach((w,i)=>{w.read=id;if(drop.has(i)){off.add(w);if(!FILLERS.has(w.key))spare=true;}});
 }
 const out=dropped(words,off),cues:Record<string,SpeechCue[]>={},pieces:Clip[][]=e.clips.map((c,i)=>{
  const mine=words.filter(w=>w.clip===i);if(!mine.length)return [c];
  const kept=mine.filter(w=>!out.has(w)),runs:Word[][]=[];
  // Hardly any talking: the clip is there for what it shows, so its length is left alone.
  const showing=mine.every(w=>!out.has(w)||FILLERS.has(w.key))&&(kept.length<3||spoken(kept)<(c.end-c.start)*0.15);
  for(const w of mine){if(out.has(w))continue;const last=runs.at(-1),prev=last?.at(-1);if(prev&&w.n===prev.n+1&&w.start-prev.end<breath)last!.push(w);else runs.push([w]);}
  const made=runs.map((run,k)=>{
   const first=run[0]!,last=run.at(-1)!,was=mine[first.n-1],next=mine[last.n+1];
   // Never back into a word that was taken out, nor into the piece before.
   const start=Math.max(c.start,was?was.end:c.start,first.start-before),end=Math.min(c.end,next?next.start:c.end,last.end+after);
   const said=cues[c.takeId]??=[];said.push(...group(run).filter(x=>!said.some(y=>y.start===x.start)));
   return {...c,id:k?uuid():c.id,start:round(start),end:round(end),transition:k===runs.length-1?c.transition:null};
  });
  return showing?[c]:made.filter(p=>clipLength(p)>=shortest);
 });
 const clips=pieces.flat();if(!clips.length)return null;
 // Whatever was laid over the video stays with the moment it was put on.
 const old=place(e),move=(t:number)=>{
  const i=Math.max(0,t<old.at(-1)!.at+old.at(-1)!.length?old.findIndex(p=>t<p.at+p.length):old.length-1),{clip,at,length}=old[i]!,here=clip.start+Math.min(length,Math.max(0,t-at))*clip.speed;
  let to=pieces.slice(0,i).flat().reduce((n,c)=>n+clipLength(c),0);
  for(const p of pieces[i]!)if(here>=p.start)to+=Math.min(clipLength(p),(here-p.start)/p.speed);
  return round(to);
 };
 const span=<T extends {start:number;end:number}>(x:T):T=>{const start=move(x.start);return {...x,start,end:round(Math.max(start+0.3,move(x.end)))};};
 const length=(cs:Clip[])=>cs.reduce((n,c)=>n+clipLength(c),0),saved=round(length(e.clips)-length(clips));
 // Captions they already have are theirs, with their own fixes in them.
 const all={...cues,...scripted},theirs=Object.fromEntries(Object.entries(e.captions.cues).filter(([,c])=>c.length)),added=Object.keys(all).some(id=>all[id]!.length&&!theirs[id]);
 const captions={...e.captions,on:true,cues:{...all,...theirs}},captioned=added||!e.captions.on;
 return {saved,captioned,off:spare,changed:saved>0.05||captioned,edit:{...e,clips,words:e.words.map(span),effects:e.effects.map(span),sounds:e.sounds.map(s=>({...s,at:move(s.at)})),overlays:e.overlays.map(o=>({...o,at:move(o.at)})),captions}};
}
