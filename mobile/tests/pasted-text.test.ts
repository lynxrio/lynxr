import assert from 'node:assert/strict';
import test from 'node:test';
import {whatPasted} from '../src/pasted-text';
const reel='https://www.instagram.com/reel/FixtureABC1/',tok='https://www.tiktok.com/@creator/video/7000000000000000001';
test('a link is a video to copy, with or without the words an app shares along with it',()=>{
 for(const text of [reel,`  ${tok}\n`,`check out this video from a creator ${tok}`])assert.equal(whatPasted(text).kind,'video');
 assert.equal(whatPasted(`${reel}\n${tok}`).kind,'videos');
});
test('a link that is not a video is never something to read out',()=>{
 for(const text of ['https://www.instagram.com/creator/','https://youtu.be/abc123','look at my page https://www.tiktok.com/@creator','www.example.com'])assert.equal(whatPasted(text).kind,'link');
});
test('words are a script, even with a link in the middle of them',()=>{
 for(const text of ['','Say hi.','Stop buying cameras. Your phone is enough.',`This is the one thing I wish someone had told me before I started filming, and it is all on ${reel} so go look at it tonight`])assert.equal(whatPasted(text).kind,'words');
});
