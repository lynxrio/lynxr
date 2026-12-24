import assert from 'node:assert/strict';
import test from 'node:test';
import {ownLines,ownProject,ownTitle,readable,secondsToSay,savedScripts,unfilmed} from '../src/studio/own-script';
import {startRoll} from '../src/studio/roll';
const ids=()=>{let n=0;return()=>`id-${++n}`;},now='2026-12-23T12:00:00.000Z';
test('a pasted script keeps every word and loses only list and heading marks',()=>{
 assert.deepEqual(ownLines('# My hook\r\n\r\n- Stop scrolling.\n2) I tried this for 30 days\n• [text] stays\n   \n***'),['My hook','Stop scrolling.','I tried this for 30 days','[text] stays']);
 assert.deepEqual(ownLines('3.5 million people do this'),['3.5 million people do this']);
 assert.deepEqual(ownLines('- [ ] film it\n- [x] post it'),['film it','post it']);
});
test('it becomes a project the teleprompter can open, one line per sentence',()=>{
 const p=ownProject('me','I tried this for a week. Here is what happened.\nIt worked for me.',ids(),now);
 assert.equal(p.ownerId,'me');assert.ok(p.script.id.startsWith('own:'));assert.ok(readable(p));
 assert.deepEqual(p.shots.map(s=>s.spoken),['I tried this for a week. Here is what happened.','It worked for me.']);
 assert.deepEqual(startRoll(p,ids(),now).shots.map(s=>s.spoken),['I tried this for a week.','Here is what happened.','It worked for me.']);
});
test('nothing to say is refused',()=>{assert.throws(()=>ownProject('me',' \n - \n',ids(),now),/Add some words/);});
test('the name is how it starts, and the time is how long it takes to say',()=>{
 assert.equal(ownTitle(['Short one.']),'Short one');
 assert.equal(ownTitle(['one two three four five six seven eight nine']),'one two three four five six seven…');
 assert.equal(secondsToSay(Array(25).fill('word').join(' ')),10);
});

test('a script saved for later is listed with the scripts, and becomes footage once it is filmed',()=>{
 let n=0;const uuid=()=>`id-${++n}`,now='2026-12-24T21:49:42.000Z',p=ownProject('sam','Test est test',uuid,now);
 assert.equal(unfilmed(p),true);
 assert.deepEqual(savedScripts([p],[]),[p]);
 // One opened from a script that is listed already is not listed twice, whichever version of it was opened.
 assert.deepEqual(savedScripts([{...p,script:{...p.script,id:'job'}}],[{id:'job'}]),[]);
 assert.deepEqual(savedScripts([{...p,script:{...p.script,id:'original:job'}}],[{id:'job'}]),[]);
 const filmed={...p,takes:[{id:'t',state:'recording'}]} as unknown as typeof p;
 assert.equal(unfilmed(filmed),false);assert.deepEqual(savedScripts([filmed],[]),[]);
});
