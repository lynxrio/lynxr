import {COMMON,near,normalizeWord,spokenWords} from './follow';
import {editShot,selected,type Attempt,type Project,type RollWord,type Shot,type Take} from './model';
import {ownLines} from './own-script';
import type {SpeechCue} from './speech';

// One continuous recording, sorted into attempts per line. Pure: every function
// returns a new project and leaves the script snapshot and the footage alone.
export type RollLine={shot:Shot;number:number;attempts:Take[];picked:Take|null;needsOneMore:boolean};

const FILLERS=new Set('um umm uh uhh uhm er erm ah hmm mm mhm'.split(' '));
const NUMBERS='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const key=(word:string)=>{const w=normalizeWord(word).replace(/'/g,'');return NUMBERS[Number(w)]&&/^\d+$/.test(w)?NUMBERS[Number(w)]!:w;};
const round=(n:number)=>Math.round(n*1000)/1000;
export const speaks=(shot:Shot)=>spokenWords(shot.spoken??'').length>0;

const ABBREVIATION=/(?:^|\s)(?:mr|mrs|ms|dr|st|vs|e\.g|i\.e|no|approx)\.$/i;
/** One line per sentence. Fragments under three words join a neighbour. */
export function splitLines(spoken:string):string[]{
  const lines:string[]=[];
  let open='';
  for(const piece of spoken.split(/(?<=[.!?…]["'”’)\]]*)\s+|\n+/)){
    const text=piece.trim();if(!text)continue;
    open=open?`${open} ${text}`:text;
    if(ABBREVIATION.test(open)||spokenWords(open).length<3)continue;
    lines.push(open);open='';
  }
  if(open){if(lines.length)lines[lines.length-1]+=` ${open}`;else lines.push(open);}
  return lines;
}
const cleared={selectedTakeId:null,trimStart:0,trimEnd:null} as const;

/** Splits untaken multi-sentence shots into one line per shot and records the roll. Call before opening the camera. */
export function startRoll(p:Project,uuid:()=>string,now:string,onlyShotId?:string):Project{
  if(p.recording)throw Error('Finish the current recording first.');
  // An earlier roll that was never sorted is kept, but it isn't a take of its first line.
  const stale=pendingRoll(p);
  let next=stale?release({...p,takes:p.takes.map(t=>t.id===stale.id?{...t,state:'archived' as const}:t)},stale):p;
  if(onlyShotId){
    const shot=next.shots.find(s=>s.id===onlyShotId);
    if(!shot||!speaks(shot))throw Error('This line has no words to say yet.');
  }else{
    next={...next,shots:next.shots.flatMap(shot=>{
      if(!speaks(shot)||next.takes.some(t=>t.shotId===shot.id))return [shot];
      const lines=splitLines(shot.spoken!);
      if(lines.length<2)return [shot];
      const total=spokenWords(shot.spoken!).length;
      return lines.map((spoken,i):Shot=>({
        ...shot,...cleared,spoken,startSeconds:null,endSeconds:null,sourceRefs:[...shot.sourceRefs],
        targetSeconds:shot.targetSeconds===null?null:round(shot.targetSeconds*spokenWords(spoken).length/total),
        ...(i===0?{}:{id:uuid(),label:`${shot.label} · ${i+1}`,visual:null,onScreen:null,caption:'',captionEnabled:false,overlayText:undefined,speechEdits:undefined,renderEdits:undefined}),
      }));
    })};
  }
  const shotIds=onlyShotId?[onlyShotId]:next.shots.filter(speaks).map(s=>s.id);
  if(!shotIds.length)throw Error('Add some words to say first.');
  return {...next,roll:{version:1,id:uuid(),startedAt:now,shotIds,state:'recording'}};
}

/** What the teleprompter says, changed right on the camera. Lines they left alone stay the same lines, and one that was filmed is never thrown away. */
export function reword(p:Project,text:string,uuid:()=>string):Project{
  if(p.recording)throw Error('Finish the current recording first.');
  if(!p.roll)throw Error('Add some words to say first.');
  const old=p.roll.shotIds.flatMap(id=>p.shots.filter(s=>s.id===id)),was=new Set(old.map(s=>s.spoken));
  const said=ownLines(text).flatMap(line=>was.has(line)?[line]:splitLines(line));
  if(!said.length||!old.length)throw Error('Add some words to say first.');
  let head=0,tail=0;const least=Math.min(old.length,said.length);
  while(head<least&&old[head]!.spoken===said[head])head++;
  while(tail<least-head&&old[old.length-1-tail]!.spoken===said[said.length-1-tail])tail++;
  const middle=old.slice(head,old.length-tail);
  const next=said.map((spoken,i):Shot=>{
    if(i<head)return old[i]!;
    if(i>=said.length-tail)return old[old.length-(said.length-i)]!;
    const same=middle[i-head];if(same)return {...same,spoken};
    const by=old[Math.min(head+middle.length,old.length)-1]??old[0]!;
    return {...by,...cleared,id:uuid(),label:`${by.label} · ${i+1}`,sourceRefs:[...by.sourceRefs],spoken,startSeconds:null,endSeconds:null,targetSeconds:null,
      visual:null,onScreen:null,caption:'',captionEnabled:false,overlayText:undefined,speechEdits:undefined,renderEdits:undefined};
  });
  const mine=new Set(old.map(s=>s.id)),shots:Shot[]=[];let at=0;
  for(const shot of p.shots){
    const to=next.findIndex(s=>s.id===shot.id);
    if(to>=0)while(at<=to)shots.push(next[at++]!);
    else if(!mine.has(shot.id)||p.takes.some(t=>t.shotId===shot.id))shots.push(shot);
  }
  while(at<next.length)shots.push(next[at++]!);
  return {...p,shots,roll:{...p.roll,shotIds:next.map(s=>s.id)}};
}

/** The recorded roll that still needs sorting, if any (also after an interruption). */
export function pendingRoll(p:Project):Take|null{
  const roll=p.roll;
  if(!roll||roll.state!=='recording')return null;
  // Native timestamps have whole seconds.
  const since=Math.floor(Date.parse(roll.startedAt)/1000)*1000;
  return p.takes.filter(t=>t.state==='ready'&&!t.attempt&&t.shotId===roll.shotIds[0]&&Date.parse(t.createdAt)>=since&&!sorted(p,t)).at(-1)??null;
}
const sorted=(p:Project,raw:Take)=>p.takes.some(t=>t.attempt&&t.file===raw.file);
const isRaw=(p:Project,t:Take)=>!t.attempt&&(!!t.rollWords||sorted(p,t));

type Heard={text:string;key:string;start:number;end:number;filler:boolean};
function clean(words:RollWord[],duration:number):Heard[]{
  let previous=0;
  return words.filter(w=>w&&typeof w.text==='string'&&Number.isFinite(w.start)&&Number.isFinite(w.end)&&key(w.text))
    .slice().sort((a,b)=>a.start-b.start).flatMap(w=>{
      const start=round(Math.max(previous,w.start)),end=round(Math.min(duration,Math.max(w.end,start+0.02)));
      if(end-start<0.01)return [];
      previous=end;const k=key(w.text);
      return [{text:w.text.trim(),key:k,start,end,filler:FILLERS.has(k)}];
    });
}
type Token={key:string;text:string;line:number;index:number;size:number};
function tokens(shots:Shot[]):Token[]{
  return shots.flatMap((shot,line)=>{
    const words=(shot.spoken??'').split(/\s+/).filter(w=>key(w));
    return words.map((text,index)=>({key:key(text),text,line,index,size:words.length}));
  });
}
/**
 * Best path of heard words through the script. Reading on is free; starting a line
 * (again) costs a little, less after a pause; landing mid-line costs more. Returns
 * the script position of each heard word, or -1 when it isn't in the script.
 */
function align(heard:Heard[],script:Token[]):number[]{
  const M=script.length,N=heard.length;
  if(!M||!N)return heard.map(()=>-1);
  let score=new Float64Array(M).fill(-Infinity),none=0;
  const from:Int32Array[]=[]; // per word and position: previous position, -1 = nothing yet, -2 = word ignored
  for(let k=0;k<N;k++){
    const word=heard[k]!,next=new Float64Array(M),back=new Int32Array(M).fill(-2);
    const restart=k&&word.start-heard[k-1]!.end>=0.5?1.6:2.2,ignore=word.filler?0:0.6;
    let best=-Infinity,bestAt=-1;
    const lineBest:[number,number][]=[];
    for(let j=0;j<M;j++){
      const line=script[j]!.line,s=score[j]!;
      if(s>best){best=s;bestAt=j;}
      if(!lineBest[line]||s>lineBest[line]![0])lineBest[line]=[s,j];
    }
    for(let j=0;j<M;j++){
      const t=script[j]!;
      next[j]=score[j]!-ignore;
      if(word.filler&&t.key!==word.key||!near(t.key,word.key))continue;
      const gain=(COMMON.has(t.key)?1:2)*(t.key===word.key?1:0.8),offset=0.9*Math.min(t.index,4);
      let top=none-offset,at=-1;
      const offer=(value:number,previous:number)=>{if(value>top){top=value;at=previous;}};
      for(let step=1;step<=5&&j-step>=0;step++)offer(score[j-step]!-0.7*(step-1),j-step);
      offer(best-restart-offset,bestAt);
      const before=lineBest[t.line-1];
      if(before)offer(before[0]-Math.min(restart,1)-offset,before[1]);
      if(top+gain>next[j]!){next[j]=top+gain;back[j]=at;}
    }
    none-=ignore;score=next;from.push(back);
  }
  const path=heard.map(()=>-1);
  let at=-1,top=none;
  for(let j=0;j<M;j++)if(score[j]!>top){top=score[j]!;at=j;}
  for(let k=N-1;k>=0&&at>=0;k--){const previous=from[k]![at]!;if(previous===-2)continue;path[k]=at;at=previous;}
  return path;
}
const PAUSE=0.45;
/**
 * Which of the words said in one recording aren't the script: side comments, chatter, and tries that were said again.
 * A line said a little differently still counts as the script. Null when they weren't really reading it.
 */
export function offScript(shots:Shot[],words:RollWord[]):Set<number>|null{
  const script=tokens(shots),heard=words.map((w):Heard=>{const k=key(w.text);return {text:w.text,key:k,start:w.start,end:w.end,filler:FILLERS.has(k)};});
  const said=heard.flatMap((w,i)=>w.filler&&!script.some(t=>t.key===w.key)?[]:[i]),out=new Set(heard.flatMap((_,i)=>said.includes(i)?[]:[i]));
  const at=align(said.map(i=>heard[i]!),script),word=(k:number)=>heard[said[k]!]!,joined=(k:number)=>k>0&&k<said.length&&word(k).start-word(k-1).end<PAUSE;
  const stretches=():[number,number][]=>{const all:[number,number][]=[];at.forEach((p,k)=>{const last=all.at(-1);if(last&&(at[k-1]!<0)===(p<0))last[1]=k;else all.push([k,k]);});return all;};
  // A little word that happens to be in the script, in the middle of a side comment, belongs to the comment.
  const parts=stretches(),long=([a,b]:[number,number])=>b-a+1;
  parts.forEach((p,i)=>{
    const before=parts[i-1],after=parts[i+1];if(at[p[0]]!<0||!before||!after||long(before)+long(after)<4)return;
    if(long(p)===1||long(p)===2&&said.slice(p[0],p[1]+1).every(k=>COMMON.has(heard[k]!.key)))for(let k=p[0];k<=p[1];k++)at[k]=-1;
  });
  for(const [a,b] of stretches()){
    if(at[a]!>=0)continue;
    const p=a?at[a-1]!:-1,q=b+1<at.length?at[b+1]!:-1,from=script[p],to=script[q],size=b-a+1;
    // Inside one line: their own words for it, or one or two extra.
    if(from&&to&&from.line===to.line&&q>p&&joined(a)&&joined(b+1)&&size<=(q-p-1)*1.5+2)continue;
    const runs:[number,number][]=[];for(let k=a;k<=b;k++)if(k>a&&joined(k))runs.at(-1)![1]=k;else runs.push([k,k]);
    // A short line that was heard as something else.
    const missed=from&&to&&to.line>from.line+1?script.filter(t=>t.line>from.line&&t.line<to.line).length:0;
    const on=from&&to&&from.line===to.line&&q>p?q-p-1:null;
    runs.forEach(([x,y],i)=>{
      const n=y-x+1,tail=from&&i===0&&joined(a)?on??from.size-1-from.index:0,lead=to&&i===runs.length-1&&joined(b+1)?on??to.index:0,room=tail+lead;
      if(room&&n<=room+1||missed&&n<=4&&n<=missed+1&&n>=missed/2)return;
      for(let k=x;k<=y;k++)out.add(said[k]!);
    });
  }
  // The last good try of each line stays. Picking a line up again partway keeps what came before that.
  type Try={line:number;ks:number[];first:number;last:number};const tries:Try[]=[];
  at.forEach((p,k)=>{
    if(p<0)return;const t=script[p]!,now=tries.at(-1);
    if(now&&now.line===t.line&&t.index>now.last){now.ks.push(k);now.last=t.index;}
    else if(now&&now.line===t.line&&t.index===now.last)now.ks.push(k);
    else tries.push({line:t.line,ks:[k],first:t.index,last:t.index});
  });
  const good=(t:Try)=>new Set(t.ks.map(k=>at[k])).size,sizeOf=(line:number)=>script.find(t=>t.line===line)!.size;
  if(!tries.some(t=>good(t)>=Math.max(Math.min(3,sizeOf(t.line)),sizeOf(t.line)*0.5)))return null;
  // What was said in the middle of a try goes with it.
  const drop=(ks:number[])=>{if(ks.length)for(let k=ks[0]!;k<=ks.at(-1)!;k++)if(at[k]!<0||ks.includes(k))out.add(said[k]!);};
  const kept=new Map<number,Try>();
  for(const t of tries){
    const was=kept.get(t.line);if(!was){kept.set(t.line,t);continue;}
    if(t.first<=1){if(good(t)>=good(was)-1){drop(was.ks);kept.set(t.line,t);}else drop(t.ks);}
    else if(t.last>=was.last){drop(was.ks.filter(k=>script[at[k]!]!.index>=t.first));kept.set(t.line,{...t,ks:[...was.ks.filter(k=>script[at[k]!]!.index<t.first),...t.ks],first:was.first});}
    else drop(t.ks);
  }
  const stays=heard.length-out.size,covered=new Set(at.filter((p,k)=>p>=0&&!out.has(said[k]!))).size;
  return stays<heard.length*0.25&&covered<script.length*0.25?null:out;
}
type Found={line:number;start:number;end:number;text:string;score:number;complete:boolean;cues:SpeechCue[]};
type Said={start:number;end:number;text:string};
/** Up to four words at a time, never leaving one word stranded when it can share. */
function captions(said:Said[]):SpeechCue[]{
  const groups:Said[][]=[];const chars=(g:Said[])=>g.map(w=>w.text).join(' ').length;
  const joined=(before:Said,after:Said)=>after.start-before.end<=0.35&&!/[.!?…]["'”’)]*$/.test(before.text);
  for(const word of said){
    const last=groups.at(-1);
    if(last&&last.length<4&&joined(last.at(-1)!,word)&&chars(last)+word.text.length<21)last.push(word);
    else groups.push([word]);
  }
  for(let i=1;i<groups.length;i++){
    const before=groups[i-1]!,group=groups[i]!;
    if(group.length===1&&before.length>2&&joined(before.at(-1)!,group[0]!))group.unshift(before.pop()!);
  }
  return groups.map(g=>({start:g[0]!.start,end:g.at(-1)!.end,text:g.map(w=>w.text).join(' ')}));
}
function measure(heard:Heard[],script:Token[],path:number[],matched:number[],duration:number):Found|null{
  const line=script[path[matched[0]!]!]!.line,offset=script.findIndex(t=>t.line===line),size=script[offset]!.size;
  const place=(k:number)=>path[k]!-offset;
  let first=matched[0]!,last=matched.at(-1)!,covered=0,extras=0,pauses=0,backtracks=0;
  const said:Said[]=[],seen=new Set<number>();
  // Misheard words sit between two matches: caption them with the script's words.
  const between=(ks:number[],a:number,b:number)=>{
    const lines=script.slice(offset+a,offset+b),pairs=Math.min(ks.length,lines.length);
    for(let i=0;i<pairs;i++)said.push({start:heard[ks[i]!]!.start,end:heard[ks[i]!]!.end,text:lines[i]!.text});
    if(pairs&&ks.length===pairs+1)said.at(-1)!.end=heard[ks.at(-1)!]!.end;
    covered+=pairs*0.6;extras+=ks.length-pairs;
  };
  const spare=(k:number)=>k>=0&&k<heard.length&&path[k]===-1&&!heard[k]!.filler;
  if(place(first)===1&&spare(first-1)&&heard[first]!.start-heard[first-1]!.end<0.5){first--;between([first],0,1);}
  let previous=-1;
  matched.forEach((k,i)=>{
    if(i){
      const before=matched[i-1]!,ks:number[]=[];
      for(let n=before+1;n<k;n++)if(!heard[n]!.filler)ks.push(n);
      if(place(k)>previous)between(ks,previous+1,place(k));else{extras+=ks.length;backtracks++;}
    }
    if(!seen.has(place(k))){seen.add(place(k));covered++;}
    said.push({start:heard[k]!.start,end:heard[k]!.end,text:script[path[k]!]!.text});
    previous=place(k);
  });
  let finished=previous===size-1;
  if(previous===size-2&&size>=4&&spare(last+1)&&heard[last+1]!.start-heard[last]!.end<0.5){last++;between([last],size-1,size);finished=true;}
  // A few stray words that happen to be in the script are not an attempt.
  if(seen.size<Math.max(Math.min(2,size),size*0.3))return null;
  let fillers=0;
  for(let k=first;k<=last;k++){if(heard[k]!.filler)fillers++;if(k>first&&heard[k]!.start-heard[k-1]!.end>0.7)pauses++;}
  const coverage=Math.min(1,covered/size),begins=place(matched[0]!)<=(size>=4?1:0);
  const lead=begins&&place(first)===1?0.35:0.12; // the first word was said too softly to be heard
  let start=Math.max(0,heard[first-1]?.end??0,heard[first]!.start-lead),end=Math.min(duration,heard[last+1]?.start??duration,heard[last]!.end+0.2);
  if(end-start<0.12){end=Math.min(duration,start+0.12);start=Math.max(0,end-0.12);}
  return {line,start:round(start),end:round(end),text:heard.slice(first,last+1).map(w=>w.text).join(' '),cues:captions(said),
    score:Math.max(0,coverage-extras*0.06-fillers*0.03-pauses*0.05-backtracks*0.2-(finished?0:0.2)),
    complete:coverage>=0.8&&seen.size>=size*0.6&&begins&&finished&&!backtracks&&extras<=Math.max(1,size*0.25)};
}
/** Every try at every line, in the order they were said. */
export function findAttempts(shots:Shot[],words:RollWord[],duration:number):Found[]{
  const heard=clean(words,duration),script=tokens(shots),path=align(heard,script);
  const groups:number[][]=[];let previous=-1;
  path.forEach((at,k)=>{
    if(at<0)return;
    const t=script[at]!,before=previous>=0?script[previous]!:null;
    if(!before||before.line!==t.line||at<=previous&&t.index<3)groups.push([k]);else groups.at(-1)!.push(k);
    previous=at;
  });
  return groups.flatMap(g=>measure(heard,script,path,g,duration)??[]);
}

const best=(a:Take,b:Take)=>Number(b.attempt?.complete??true)-Number(a.attempt?.complete??true)||(b.attempt?.score??1)-(a.attempt?.score??1)||b.createdAt.localeCompare(a.createdAt);
const choices=(p:Project,shotId:string,except?:string)=>p.takes.filter(t=>t.shotId===shotId&&t.state==='ready'&&t.id!==except&&!isRaw(p,t)).sort(best);
/** Native recording selects the whole roll on its first line; put that line's earlier pick back. */
function release(p:Project,raw:Take):Project{
  const shot=p.shots.find(s=>s.selectedTakeId===raw.id);
  if(!shot)return p;
  const earlier=choices(p,shot.id,raw.id).find(t=>t.attempt?.complete??true);
  return earlier?pickAttempt(p,shot.id,earlier.id):editShot(p,shot.id,cleared);
}

/** Groups attempts by line, picks the best complete one per line, sets trims, captions and pause cuts. */
export function sortRoll(p:Project,take:Take,words:RollWord[],uuid:()=>string):Project{
  const duration=take.duration;
  if(take.state!=='ready'||!duration||duration<0.1)throw Error('This recording can’t be played.');
  const roll=p.roll?{...p.roll,state:'sorted' as const}:undefined;
  if(sorted(p,take))return {...p,roll};
  const wanted=p.roll?new Set(p.roll.shotIds):null;
  const shots=p.shots.filter(s=>speaks(s)&&(!wanted||wanted.has(s.id)));
  const {rollWords,analysis:_analysis,speech:_speech,attempt:_attempt,...media}=take;
  const heardBy=rollWords??{version:1 as const,engine:'unknown',locale:'en-US',words:structuredClone(words)};
  const found=findAttempts(shots,words,duration),rollId=p.roll?.id??take.id;
  const attempts=found.map((f,i):Take=>({...media,id:uuid(),shotId:shots[f.line]!.id,state:'ready',
    speech:{engine:heardBy.engine,locale:heardBy.locale,cues:f.cues},
    // People usually stop once they like it, so a near tie goes to the later try.
    attempt:{rollId,start:f.start,end:f.end,text:f.text,score:round(Math.min(1,f.score*0.98+0.02*(i+1)/found.length)),complete:f.complete} satisfies Attempt}));
  let next=release({...p,roll,takes:[...p.takes.map(t=>t.id===take.id?{...t,rollWords:heardBy}:t),...attempts]},take);
  for(const shot of shots){
    const pick=attempts.filter(t=>t.shotId===shot.id&&t.attempt!.complete).sort(best)[0];
    if(pick)next=pickAttempt(next,shot.id,pick.id);
  }
  return next;
}

const lastRaw=(p:Project):Take|undefined=>{
  if(!p.roll)return undefined;
  const {startedAt,shotIds}=p.roll,since=Math.floor(Date.parse(startedAt)/1000)*1000;
  return p.takes.filter(t=>t.state==='ready'&&!t.attempt&&!!t.duration&&t.shotId===shotIds[0]&&Date.parse(t.createdAt)>=since).at(-1);
};
/** The recording as it was filmed, standing in for all of its lines. Nothing they said is left out. */
export function keepWhole(p:Project,take=lastRaw(p)):Project{
  if(!p.roll||!take?.duration)return p;
  const ids=p.roll.shotIds,takes=p.takes.map(t=>t.id===take.id?{...t,covers:ids}:t);
  return ids.reduce<Project>((next,id)=>editShot(next,id,id===take.shotId?{selectedTakeId:take.id,trimStart:0,trimEnd:take.duration}:cleared),{...p,takes,roll:{...p.roll,state:'sorted' as const}});
}
/** What a finished recording becomes. The best try of each line when every line was heard whole, and otherwise all of it: they stopped filming, so there is always something to edit. */
export function filmed(p:Project,take:Take,words:RollWord[],uuid:()=>string):Project{
  const next=sortRoll(p,take,words,uuid),roll=next.roll;
  if(!roll)return next;
  return roll.shotIds.every(id=>next.shots.some(s=>s.id===id&&selected(next,s)?.attempt?.rollId===roll.id))?next:keepWhole(next,take);
}
/** A recording from before that was turned down, with nothing picked from it. */
export const turnedDown=(p:Project)=>p.roll?.state==='sorted'&&!!lastRaw(p)&&p.roll.shotIds.every(id=>!p.shots.some(s=>s.id===id&&s.selectedTakeId));
/** One recording stands in for every line that was filmed in it. */
export const isWhole=(p:Project)=>p.shots.some(s=>!!selected(p,s)?.covers);
/** There is footage for this line, on its own or inside the whole recording. */
export const covered=(p:Project,shot:Shot)=>!!selected(p,shot)||p.shots.some(s=>selected(p,s)?.covers?.includes(shot.id));
/** A take that got cut off is kept but never chosen. Where there is nothing else, it is what they have, so it is used. */
export function cutOff(p:Project):Project{
  return p.shots.reduce((next,shot)=>{
    if(p.recording||covered(p,shot))return next;
    const take=p.takes.filter(t=>t.shotId===shot.id&&t.state==='ready'&&t.interrupted&&!!t.duration&&!t.attempt&&!isRaw(p,t)&&t.id!==pendingRoll(p)?.id).at(-1);
    return take?editShot(next,shot.id,{selectedTakeId:take.id,trimStart:0,trimEnd:take.duration}):next;
  },p);
}

/** Speaking lines in order, with their attempts (best first). */
export function rollLines(p:Project):RollLine[]{
  return p.shots.filter(speaks).map((shot,i)=>{
    const chosen=selected(p,shot),picked=chosen&&!isRaw(p,chosen)?chosen:null;
    return {shot,number:i+1,attempts:choices(p,shot.id,pendingRoll(p)?.id),picked:picked?.id===pendingRoll(p)?.id?null:picked,needsOneMore:!picked||picked.id===pendingRoll(p)?.id};
  });
}

/** Swaps a line to another attempt with matching trims and captions. */
export function pickAttempt(p:Project,shotId:string,takeId:string):Project{
  const shot=p.shots.find(s=>s.id===shotId),take=p.takes.find(t=>t.id===takeId&&t.shotId===shotId&&t.state==='ready');
  if(!shot||!take)throw Error('That take isn’t available for this line.');
  if(!take.attempt)return editShot(p,shotId,{selectedTakeId:takeId,trimStart:0,trimEnd:take.duration});
  const cues=take.speech?.cues??[];
  // Caption edits someone already made to this take are kept.
  const speechEdits=shot.speechEdits?.[takeId]||!cues.length?shot.speechEdits:{...shot.speechEdits,[takeId]:{takeId,cues,enabled:true,removePauses:true}};
  return editShot(p,shotId,{selectedTakeId:takeId,trimStart:take.attempt.start,trimEnd:take.attempt.end,...(speechEdits?{speechEdits}:{})});
}
