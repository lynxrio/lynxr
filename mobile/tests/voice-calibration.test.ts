import test from 'node:test';
import assert from 'node:assert/strict';
import {calibrationHooks,summarizeVoice,voiceSnapshot,type VoiceSnapshot} from '../src/voice-calibration';

function cue(text:string,start:number,end:number){return {text,start,end};}
function analyzedSnapshot():VoiceSnapshot{
 return {
  version:1,
  recording:false,
  analyzing:false,
  recordings:[
   {id:'r0',slot:0,duration:4,recordedAt:'2026-12-21T01:00:00Z',speech:{engine:'apple_on_device',locale:'en-US',cues:[cue('Here is one small change that helped me',0.2,3.4)]}},
   {id:'r1',slot:1,duration:4,recordedAt:'2026-12-21T01:01:00Z',speech:{engine:'apple_on_device',locale:'en-US',cues:[cue('I tried something new today and learned fast',0.2,3.6)]}},
   {id:'r2',slot:2,duration:4,recordedAt:'2026-12-21T01:02:00Z',speech:{engine:'apple_on_device',locale:'en-US',cues:[cue('Start small and test one clear hook first',0.1,3.5)]}},
  ],
 };
}

test('calibrationHooks provides three original authored prompts',()=>{
 assert.equal(calibrationHooks.length,3);
 for(const h of calibrationHooks)assert.ok(h.length>15);
});

test('voiceSnapshot accepts valid on-device snapshots and rejects malformed/non-local entries',()=>{
 const snap=analyzedSnapshot();
 assert.deepEqual(voiceSnapshot(JSON.stringify(snap)),snap);
 assert.throws(()=>voiceSnapshot(JSON.stringify({...snap,version:2})));
 assert.throws(()=>voiceSnapshot(JSON.stringify({...snap,recordings:[{...snap.recordings[0],slot:0},{...snap.recordings[1],slot:0}]})));
 assert.throws(()=>voiceSnapshot(JSON.stringify({...snap,recordings:[{...snap.recordings[0],speech:{engine:'cloud',locale:'en-US',cues:[]}}]})));
 assert.throws(()=>voiceSnapshot(JSON.stringify({...snap,recordings:[{...snap.recordings[0],duration:100}]})));
});

test('summarizeVoice computes bounded on-device timing estimates without guessing on incomplete hooks',()=>{
 const snap=analyzedSnapshot();
 const summary=summarizeVoice(snap,{delivery:'  Calm and direct  ',pronunciation:'  Lynxr = LINK-sur  '},'2026-12-21T01:05:00Z');
 assert.equal(summary.version,1);
 assert.equal(summary.kind,'on_device_timing_estimate');
 assert.equal(summary.hooks,3);
 assert.equal(summary.durationSeconds,12);
 assert.equal(summary.deliveryPreference,'Calm and direct');
 assert.equal(summary.pronunciationPreference,'Lynxr = LINK-sur');
 assert.ok(summary.suggestedWpm>=60&&summary.suggestedWpm<=240);
 assert.throws(()=>summarizeVoice({...snap,recording:true},{delivery:'',pronunciation:''},'2026-12-21T01:05:00Z'),/Finish recording/);
 assert.throws(()=>summarizeVoice({...snap,recordings:snap.recordings.slice(0,2)},{delivery:'',pronunciation:''},'2026-12-21T01:05:00Z'),/all three hooks/);
 assert.throws(()=>summarizeVoice(snap,{delivery:'x'.repeat(301),pronunciation:''},'2026-12-21T01:05:00Z'),/300 characters/);
 const unanalyzed=analyzedSnapshot();delete unanalyzed.recordings[2].speech;
 assert.throws(()=>summarizeVoice(unanalyzed,{delivery:'',pronunciation:''},'2026-12-21T01:05:00Z'),/On-device speech timing/);
 const sparse=analyzedSnapshot();sparse.recordings[0].speech!.cues=[cue('Hi there',0.1,0.8)];
 assert.throws(()=>summarizeVoice(sparse,{delivery:'',pronunciation:''},'2026-12-21T01:05:00Z'),/Too little speech/);
});

test('saved timing summary survives audio removal but rejects transcript or arbitrary metadata',()=>{
 const summary=summarizeVoice(analyzedSnapshot(),{delivery:'Natural',pronunciation:''},'2026-12-21T01:05:00Z');
 const local={version:1,recordings:[],recording:false,analyzing:false,summary};
 assert.deepEqual(voiceSnapshot(JSON.stringify(local)).summary,summary);
 for(const patch of [{rawTranscript:'private words'},{suggestedWpm:999},{speechSeconds:20},{kind:'personality_score'},{recognizedWords:0}]){
  assert.throws(()=>voiceSnapshot(JSON.stringify({...local,summary:{...summary,...patch}})));
 }
 assert.throws(()=>voiceSnapshot(JSON.stringify({...local,summary:null})));
});
