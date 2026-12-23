import saved from './story.json';
export type Kind='ready'|'note'|'giant'|'swap'|'film'|'build'|'wall'|'fonts'|'stamp'|'double'|'pair'|'count'|'drop'|'logo'|'lines'|'slam'|'stack';
export type Frame={kind:Kind;words:string;seconds:number};
/** The first open, cut like a trailer. The words live in story.json so they can change without touching the drawing. */
export const story=saved as Frame[];
/** The ways in show from the first stack on. */
export const finale=story.findIndex(f=>f.kind==='stack');
/** This one stays up until they sign in. */
export const last=story.length-1;
/** The song starts on the tap. The ring takes this long to close before the first cut. */
export const ring=0.76;
/** Where in the song a frame starts, in seconds. The frames are cut to its beats, which speed up from 0.78s apart to 0.55s. */
export const cue=(at:number)=>story.slice(1,at).reduce((t,f)=>t+f.seconds,ring);
export const linesOf=(f:Frame)=>f.words.split('\n').map(l=>l.trim()).filter(Boolean);

// Anton's own advance widths per em, so a word can be cut to any width and height without waiting for a layout pass.
const widths:Record<string,number>={A:.485,B:.479,C:.474,D:.493,E:.412,F:.399,G:.485,H:.499,I:.227,J:.466,K:.472,L:.397,M:.746,N:.498,O:.486,P:.472,Q:.494,R:.477,S:.461,T:.396,U:.474,V:.469,W:.712,X:.484,Y:.446,Z:.41,'1':.331,' ':.234,'.':.229,',':.236,'!':.229,'?':.492,"'":.214,'’':.232,'-':.311,'&':.52};
export const cap=1760/2048,lineBox=3083/2048;
export const advance=(text:string)=>[...text.toUpperCase()].reduce((w,c)=>w+(widths[c]??.494),0);
