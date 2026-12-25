import {test} from 'node:test';
import assert from 'node:assert/strict';
import {audioSettings} from '../src/studio/audio';
import type {AudioMix} from '../src/studio/model';
const mix:AudioMix={originalVolume:1,track:{kind:'imported',file:'media/fixture.m4a',duration:10,trimStart:0,trimEnd:10,volume:0.5,waveform:Array(64).fill(0.1),usageAcknowledgedAt:'2026-12-19T00:00:00Z'}};
test('valid trim and volume preserve imported provenance and immutable original settings',()=>{
 const before=structuredClone(mix),changed=audioSettings(mix,'25','2','8','75');
 assert.equal(changed.originalVolume,0.25);assert.equal(changed.track?.volume,0.75);assert.equal(changed.track?.trimStart,2);assert.equal(changed.track?.trimEnd,8);
 assert.deepEqual(changed.track?.waveform,mix.track?.waveform);assert.equal(changed.track?.usageAcknowledgedAt,mix.track?.usageAcknowledgedAt);assert.deepEqual(mix,before);
});
test('empty, nonfinite, out-of-range and reversed audio edits are rejected',()=>{
 for(const input of [['','0','10','50'],['101','0','10','50'],['100','NaN','10','50'],['100','-1','10','50'],['100','3','2','50'],['100','0','11','50'],['100','0','10','-5'],['100','0','10','Infinity']])assert.throws(()=>audioSettings(mix,...input as [string,string,string,string]));
});
test('old projects can adjust original volume without attaching a track',()=>{
 assert.deepEqual(audioSettings({originalVolume:1},'0','','',''),{originalVolume:0});
});
