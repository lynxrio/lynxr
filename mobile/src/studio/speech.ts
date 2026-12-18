export type SpeechCue={start:number;end:number;text:string};
export type SpeechEdit={takeId:string;cues:SpeechCue[];enabled:boolean;removePauses:boolean};
export function validateCues(value:unknown,duration:number):SpeechCue[] {
  if(!Array.isArray(value)||value.length>500||!Number.isFinite(duration)||duration<=0)throw Error('Speech timing is invalid. Original media is retained.');
  let previous=0;
  return value.map(c=>{
    if(!c||typeof c.text!=='string'||!c.text.trim()||c.text.length>280||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<previous||c.end<=c.start||c.end>duration+0.001)throw Error('Use ordered, non-overlapping caption times within the selected take and at most 280 characters per cue.');
    previous=c.end;return {start:c.start,end:c.end,text:c.text};
  });
}
/** Conservative speech-gap suggestions, not an acoustic silence detector. */
export function speechRanges(start:number,end:number,cues:SpeechCue[],remove:boolean):[number,number][] {
  if(!remove||!cues.length)return [[start,end]];
  const regions=cues.map(c=>[Math.max(start,c.start-0.15),Math.min(end,c.end+0.15)] as [number,number]).filter(([a,b])=>b>a);
  if(!regions.length)throw Error('No recognized speech lies in this trim. Disable pause removal or review the trim.');
  const result:[number,number][]=[];
  for(const [a,b] of regions){const last=result.at(-1);if(last&&a-last[1]<0.35)last[1]=Math.max(last[1],b);else result.push([a,b]);}
  return result;
}
