import type {Adaptation} from '../contracts';
import {spokenWords} from './follow';
import {newProject,type Project} from './model';
/** Their own words, tidied only of what a notes app adds: list marks, heading marks, empty lines. One paragraph each; filming splits them into lines. */
export function ownLines(text:string):string[]{
 return text.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/[\u200b\ufeff]/g,'').split('\n').map(line=>line.replace(/^\s*(?:#{1,6}\s+|[-*•–]\s+(?:\[[ xX]\]\s+)?|\d{1,2}[.)]\s+)/,'').replace(/\s+/g,' ').trim()).filter(line=>spokenWords(line).length>0);
}
/** About how long it takes to say, at an easy pace. The camera films ten minutes in one go. */
export const longest=600;
export const secondsToSay=(text:string)=>Math.round(ownLines(text).reduce((n,line)=>n+spokenWords(line).length,0)/2.5);
/** How it starts, short enough to be a name. */
export function ownTitle(lines:string[]){
 const words=(lines[0]??'').split(' '),start=words.slice(0,7).join(' ');
 const name=start.length>48?start.slice(0,47).trimEnd():start.replace(/[.,;:]+$/,'');
 return name+(name.length<(lines[0]??'').replace(/[.,;:]+$/,'').length?'…':'');
}
/** A script they already had, ready for the teleprompter. It lives on this iPhone like everything they film. */
export function ownProject(owner:string,text:string,uuid:()=>string,now:string):Project{
 const lines=ownLines(text);
 if(!lines.length)throw Error('Add some words to say first.');
 const title=ownTitle(lines),job:Adaptation={id:'own:'+uuid(),title,status:'done',adaptation:{beats:lines.map(say=>({say,do:'',show:''}))}};
 return newProject(owner,job,title,uuid,now);
}
/** Has words to say and nothing filmed yet. */
export const readable=(p:Project)=>!p.takes.some(t=>t.state==='ready')&&p.shots.some(s=>spokenWords(s.spoken??'').length>0);
/** Only words so far. It is a script, and turns into footage with its first take. */
export const unfilmed=(p:Project)=>readable(p)&&!p.takes.length&&!p.recording;
/** The scripts kept on this iPhone. One that was opened from a script lynxr wrote is left out, as that one is listed already. */
export function savedScripts<P extends Project>(projects:P[],jobs:Pick<Adaptation,'id'>[]):P[]{
 const listed=new Set(jobs.flatMap(j=>[j.id,'original:'+j.id]));
 return projects.filter(p=>unfilmed(p)&&!listed.has(p.script.id));
}
