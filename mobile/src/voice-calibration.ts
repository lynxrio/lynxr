import type {SpeechCue} from './studio/speech';
import {validateCues} from './studio/speech';
import {readProfile} from '../../shared/creator-profile';
export const calibrationHooks=[
 'Here is one small change that made creating easier for me.',
 'I tried something new today, and this is what I learned.',
 'If you are starting from scratch, here is what I would try first.',
] as const;
export type VoiceRecording={id:string;slot:number;duration:number;recordedAt:string;speech?:{engine:'apple_on_device';locale:'en-US';cues:SpeechCue[]}};
export type VoiceSnapshot={version:1;summary?:VoiceSummary;recordings:VoiceRecording[];recording:boolean;analyzing:boolean};
export type {VoiceSummary} from '../../shared/creator-profile';
import type {VoiceSummary} from '../../shared/creator-profile';
export function voiceSnapshot(raw:string):VoiceSnapshot{
 const v=JSON.parse(raw);
 if(!v||v.version!==1||!Array.isArray(v.recordings)||v.recordings.length>3||typeof v.recording!=='boolean'||typeof v.analyzing!=='boolean')throw Error('Voice calibration is incompatible. Your local recordings are retained.');
 const slots=new Set<number>();
 for(const r of v.recordings){
  if(!r||typeof r.id!=='string'||!Number.isSafeInteger(r.slot)||r.slot<0||r.slot>2||slots.has(r.slot)||!Number.isFinite(r.duration)||r.duration<1||r.duration>46||typeof r.recordedAt!=='string'||!Number.isFinite(Date.parse(r.recordedAt)))throw Error('A calibration recording is incompatible. Recordings are retained.');
  slots.add(r.slot);
  if(r.speech){if(r.speech.engine!=='apple_on_device'||r.speech.locale!=='en-US')throw Error('Calibration requires on-device timing.');validateCues(r.speech.cues,r.duration);}
 }
 if(v.summary!==undefined)validatedVoiceSummary(v.summary);
 return v;
}
export function validatedVoiceSummary(value:unknown):VoiceSummary{
 const summary=readProfile({creatorProfile:{version:1,step:'voice',niches:[],weeklyGoal:3,consistency:'build',voiceCalibration:value}}).voiceCalibration;
 if(!summary)throw Error('Voice timing summary is unavailable. Use manual speed.');
 return summary;
}
/** Speech timing estimates only. No pitch, accent, personality or appearance inference. */
export function summarizeVoice(snapshot:VoiceSnapshot,preferences:{delivery:string;pronunciation:string},now:string):VoiceSummary{
 if(snapshot.recording||snapshot.analyzing||snapshot.recordings.length!==3||new Set(snapshot.recordings.map(r=>r.slot)).size!==3)throw Error('Finish recording and analyzing all three hooks first.');
 if(!Number.isFinite(Date.parse(now))||Object.values(preferences).some(v=>typeof v!=='string'||v.length>300))throw Error('Use at most 300 characters for each voice preference.');
 let words=0,duration=0,speech=0;
 for(const r of snapshot.recordings){
  if(r.speech?.engine!=='apple_on_device')throw Error('On-device speech timing is unavailable. Retry recognition or use manual speed.');
  const cues=validateCues(r.speech.cues,r.duration);if(!cues.length)throw Error('No meaningful speech was recognized. Record the hook again.');
  const count=cues.reduce((n,c)=>n+c.text.trim().split(/\s+/u).filter(w=>/[\p{L}\p{N}]/u.test(w)).length,0);
  if(count<3)throw Error('Too little speech was recognized in a hook. Record at least a short sentence.');
  words+=count;duration+=r.duration;speech+=cues.reduce((n,c)=>n+c.end-c.start,0);
 }
 if(speech<=0||speech>duration+0.003)throw Error('Speech timing is inconsistent. Retry recognition.');
 // Include delivery pauses in reading pace; bounded suggestion remains editable.
 const rate=words/duration*60;
 return {version:1,kind:'on_device_timing_estimate',measuredAt:now,hooks:3,recognizedWords:words,durationSeconds:Math.round(duration*100)/100,speechSeconds:Math.round(speech*100)/100,pauseSeconds:Math.round(Math.max(0,duration-speech)*100)/100,suggestedWpm:Math.max(60,Math.min(240,Math.round(rate))),deliveryPreference:preferences.delivery.trim(),pronunciationPreference:preferences.pronunciation.trim()};
}
