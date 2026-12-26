/** The little video in "how lynxr works": what is said in it, what gets cut, and when. */
export const said=['my','cat','um','edits','wait','edits','like','all','of','uh','my','videos'] as const;
/** Each cut, as places in `said`. The person taps the first one; lynxr does the rest. */
export const cuts=[[2],[3,4],[6],[9]] as const;
/** Seconds from the first word that each cut starts, and how many it takes off a video this long. */
export const long=19,off=[{at:2,takes:1},{at:4,takes:3},{at:9.5,takes:1},{at:14,takes:2}] as const;
export const lengthAfter=(done:number)=>long-off.slice(0,done).reduce((sum,o)=>sum+o.takes,0);
/** Which cut takes a word out, or -1 when it stays. */
export const cutOf=(word:number)=>cuts.findIndex(c=>(c as readonly number[]).includes(word));
export type Spot={x:number;line:number};
/** Where every word sits once the first `done` cuts are made. A word that is gone keeps no room, and sits where the next one starts. */
export function flow(widths:readonly number[],done:number,room:number,space:number):Spot[]{
 const spots:Spot[]=[];let x=0,line=0;
 widths.forEach((w,i)=>{
  const cut=cutOf(i),gone=cut>=0&&cut<done;
  if(!gone&&x>0&&x+w>room){x=0;line++;}
  spots.push({x,line});
  if(!gone)x+=w+space;
 });
 return spots;
}
/** Milliseconds after the tap that lynxr gets to each of his cuts, that the video opens up, that its two captions start, and that it is done. */
export const beats={cuts:[1300,2200,3000],open:4000,captions:[4800,6250],done:7800} as const;
