import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceScript,followTarget,spokenWords} from '../src/studio/follow';

const script = spokenWords('Welcome back to the studio. Today we talk about trust.');

test('exact speech advances one script word at a time',()=>{
 assert.equal(advanceScript(script,'welcome'),1);
 assert.equal(advanceScript(script,'Welcome back to the'),4);
});

test('repeated words never move the prompt backwards',()=>{
 const at = advanceScript(script,'Welcome back to the studio');
 assert.equal(advanceScript(script,'Welcome back to the studio welcome back'),at);
});

test('skipped lines advance when the speaker jumps within the lookahead',()=>{
 assert.equal(advanceScript(script,'Welcome about trust'),script.length);
 assert.equal(advanceScript(script,'Welcome trust'),script.indexOf('trust')+1);
});

test('filler and mispronounced words do not stall the following word',()=>{
 assert.equal(advanceScript(script,'um welcome uh back studeo today'),6);
});

test('unmatched speech leaves the position unchanged',()=>{
 assert.equal(advanceScript(script,'completely different sentence'),0);
});

test('target offset stays inside the scroll bounds and starts at the top',()=>{
 assert.equal(followTarget(script,'',1000,300),0);
 assert.equal(followTarget(script,'Welcome back to the studio. Today we talk about trust.',1000,300),700);
 assert.equal(Math.round(followTarget(script,'Welcome',1000,300)),0);
 assert.equal(followTarget(script,'Welcome',100,300),0);
});

test('a short script moves through a padded reading guide without a fixed caption panel',()=>{
 const short=spokenWords('One short line');
 assert.equal(followTarget(short,'',235,200,true),0);
 assert.ok(followTarget(short,'One',235,200,true)>0);
 assert.equal(followTarget(short,'One short line',235,200,true),35);
 assert.equal(followTarget(short,'One',0,0,true),0);
});
