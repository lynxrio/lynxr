import test from 'node:test';
import assert from 'node:assert/strict';
import {prompterPixelsPerSecond} from '../src/studio/prompter-pace';

test('reading pace uses laid-out text rather than font guesses or scrolling padding',()=>{
 // 120 words at 120 WPM traverse 600px of real text in one minute.
 assert.equal(prompterPixelsPerSecond(120,120,600),10);
 // Larger type/narrower wrapping doubles text height without changing WPM.
 assert.equal(prompterPixelsPerSecond(120,120,1200),20);
 assert.equal(prompterPixelsPerSecond(180,120,600),15);
 // Very short scripts still move at the selected reading pace.
 assert.equal(prompterPixelsPerSecond(120,4,80),40);
});
test('missing layout, silent beats and invalid saved estimates never guess a pace',()=>{
 for(const values of [[120,0,80],[120,5,0],[59,5,80],[241,5,80],[NaN,5,80],[120,Infinity,80],[120,5,Infinity],[120,1.5,80],[120,5,-2]]){
  assert.equal(prompterPixelsPerSecond(...values as [number,number,number]),0);
 }
});
