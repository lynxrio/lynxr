import saved from './story.json';
export type Kind='ready'|'note'|'giant'|'swap'|'film'|'build'|'wall'|'fonts'|'stamp'|'double'|'pair'|'count'|'drop'|'logo'|'lines'|'slam'|'stack';
export type Frame={kind:Kind;words:string;seconds:number};
/** The first open, cut like a trailer. The words live in story.json so they can change without touching the drawing. */
export const story=saved as Frame[];
/** The ways in show from the first stack on. */
export const finale=story.findIndex(f=>f.kind==='stack');
/** This one stays up until they sign in. */
export const last=story.length-1;
/** Every beat of the opening song, in seconds, measured from the file. It speeds up from 0.78s apart to 0.57s. */
const beats=[0.3,1.07,1.85,2.63,3.39,4.13,4.87,5.61,6.31,7.03,7.75,8.45,9.13,9.81,10.48,11.15,11.81,12.46,13.11,13.74,14.4,15.02,15.64,16.25,16.85,17.43,18.06,18.64,19.22,19.8,20.39,20.97,21.52,22.08,22.65,23.21,23.78];
const nearest=(t:number)=>beats.reduce((best,b,i)=>Math.abs(b-t)<Math.abs(beats[best]!-t)?i:best,0);
// The song starts on the tap and the ring closes to the first cut. Each frame then starts on the beat closest to where its seconds put it, never two on one.
const starts=story.slice(1).reduce<{sum:number;on:number[]}>(({sum,on},f)=>({sum:sum+f.seconds,on:[...on,Math.min(beats.length-1,Math.max(nearest(sum),(on.at(-1)??0)+1))]}),{sum:0.76,on:[]}).on;
/** Where in the song a frame starts, in seconds. */
export const cue=(at:number)=>beats[starts[Math.min(starts.length,Math.max(1,at))-1]!]!;
/** How long after `start` a number of beats comes, in seconds. Parts of a beat count too. */
export const beatsAfter=(start:number,count:number)=>{const at=Math.min(beats.length-1.001,nearest(start)+count),i=Math.floor(at);return Math.max(0,beats[i]!+(beats[i+1]!-beats[i]!)*(at-i)-start);};
export const linesOf=(f:Frame)=>f.words.split('\n').map(l=>l.trim()).filter(Boolean);

// Anton's own advance widths per em, so a word can be cut to any width and height without waiting for a layout pass.
const widths:Record<string,number>={A:.485,B:.479,C:.474,D:.493,E:.412,F:.399,G:.485,H:.499,I:.227,J:.466,K:.472,L:.397,M:.746,N:.498,O:.486,P:.472,Q:.494,R:.477,S:.461,T:.396,U:.474,V:.469,W:.712,X:.484,Y:.446,Z:.41,'1':.331,' ':.234,'.':.229,',':.236,'!':.229,'?':.492,"'":.214,'’':.232,'-':.311,'&':.52};
export const cap=1760/2048,lineBox=3083/2048;
export const advance=(text:string)=>[...text.toUpperCase()].reduce((w,c)=>w+(widths[c]??.494),0);
