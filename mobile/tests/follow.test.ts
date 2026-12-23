import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceScript,followSpeech,followStart,followTarget,lineStartsOf,spokenWords} from '../src/studio/follow';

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
 assert.equal(followTarget(advanceScript(script,''),script.length,1000,300),0);
 assert.equal(followTarget(advanceScript(script,'Welcome back to the studio. Today we talk about trust.'),script.length,1000,300),700);
 assert.equal(Math.round(followTarget(advanceScript(script,'Welcome'),script.length,1000,300)),0);
 assert.equal(followTarget(advanceScript(script,'Welcome'),script.length,100,300),0);
});

test('a short script moves through a padded reading guide without a fixed caption panel',()=>{
 const short=spokenWords('One short line');
 assert.equal(followTarget(advanceScript(short,''),short.length,235,200,true),0);
 assert.ok(followTarget(advanceScript(short,'One'),short.length,235,200,true)>0);
 assert.equal(followTarget(advanceScript(short,'One short line'),short.length,235,200,true),35);
 assert.equal(followTarget(advanceScript(short,'One'),short.length,0,0,true),0);
});

const long = spokenWords('I used to hate filming because I could never remember the lines and the takes took me all day so I tried this app and the script sits right under the camera');
const say = (state: ReturnType<typeof followStart>, text: string, final = false) => followSpeech(state, long, text, final);

test('ad-libbed common words do not jump ahead',()=>{
 assert.equal(advanceScript(long,'I used to hate filming because and the the so'),6);
});

test('three script words in a row prove a skip even when each is common',()=>{
 const common = spokenWords('Welcome maybe it is what it was');
 assert.equal(advanceScript(common,'welcome what it was'),common.length);
});

test('a final result keeps the place when recognition restarts',()=>{
 let state = say(followStart(),'I used to hate filming because I could never remember the lines',true);
 assert.equal(state.at,12);
 state = say(state,'');
 state = say(state,'and the takes took me');
 assert.equal(state.at,17);
});

test('a transcript cleared by a pause keeps the place without a final result',()=>{
 let state = say(followStart(),'I used to hate filming because I could never remember the lines');
 state = say(state,'and');
 state = say(state,'and the takes');
 assert.equal(state.at,15);
});

test('revised partial results neither move back nor count words twice',()=>{
 let state = say(followStart(),'I used to hate');
 state = say(state,'I used two');
 state = say(state,'I used to hate filming');
 assert.equal(state.at,5);
});

test('a new take starts from the top',()=>{
 assert.equal(say(followStart(),'I used').at,2);
});

const lines = ['I used to hate filming.', 'My phone kept falling off the shelf.', 'Now it is easy.'];
const joined = spokenWords(lines.join(' ')), starts = lineStartsOf(lines);
const roll = (...heard: (string | [string])[]) => heard.reduce((state, text) =>
  followSpeech(state, joined, typeof text === 'string' ? text : text[0], typeof text !== 'string', starts), followStart());

test('line starts count spoken words and skip empty lines',()=>{
 assert.deepEqual(starts,[0,5,12]);
 assert.deepEqual(lineStartsOf(['One two','','three']),[0,2]);
});

test('saying a line again moves the prompt back, then it reads on',()=>{
 assert.equal(roll('I used to hate filming').at,5);
 assert.equal(roll('I used to hate filming','I used to hate filming my phone kept falling my phone kept').at,8);
 const again=['I used to hate filming my phone kept falling','I used to hate filming my phone kept falling my phone kept'];
 assert.equal(roll(...again,again[1]+' falling off the shelf').at,12);
});

test('an earlier line can be repeated after a pause or a restart',()=>{
 assert.equal(roll(['I used to hate filming my phone kept falling off the shelf'],'I used to hate').at,4);
 assert.equal(roll('I used to hate filming my phone kept falling off','I used','I used to hate filming').at,5);
});

test('used-up words do not pull the prompt back twice',()=>{
 const heard='I used to hate filming my phone kept falling my phone kept';
 assert.equal(roll('I used to hate filming my phone kept falling',heard,heard,heard+' falling').at,9);
});

test('ad-libs, common words and revisions never move back',()=>{
 assert.equal(roll('I used to hate filming','I used to hate filming and it was so i just').at,5);
 assert.equal(roll('I used to hate filming','I used to hate').at,5);
 assert.equal(roll('I used to hate filming my phone','I used to hate filming my phone it was so i can').at,7);
 assert.equal(roll('I used to hate filming my phone','I used to hate filming my phone the shelf').at,12,'reading ahead still wins');
});

test('without line starts a repeat holds its place',()=>{
 assert.equal(followSpeech(followSpeech(followStart(),joined,'I used to hate filming my phone'),joined,'I used to hate filming my phone I used to hate').at,7);
});
