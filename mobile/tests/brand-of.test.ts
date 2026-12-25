import assert from 'node:assert/strict';
import test from 'node:test';
import {none,readFiling,scriptBrand,videoBrand} from '../src/redesign/brand-of';
import {ownProject} from '../src/studio/own-script';
const known=new Set(['glow','peak']),video=()=>{let n=0;return ownProject('sam','Some words',()=>`id-${++n}`,'2026-12-24T22:00:00.000Z');};
test('a script is with the brand it was written for until it is moved',()=>{
 assert.equal(scriptBrand({id:'a',brandId:'glow'},{},known),'glow');
 assert.equal(scriptBrand({id:'a',brandId:'glow'},{a:'peak'},known),'peak');
 assert.equal(scriptBrand({id:'a',brandId:'glow'},{a:''},known),none);
});
test('anything without a brand, or with one that is gone, still has a place',()=>{
 assert.equal(scriptBrand({id:'a',brandId:null},{},known),none);
 assert.equal(scriptBrand({id:'a',brandId:'gone'},{},known),none);
 assert.equal(videoBrand(video(),{},known),none);
});
test('a video follows its script, and can be moved on its own',()=>{
 const p=video(),from={...p,script:{...p.script,id:'original:a'}};
 assert.equal(videoBrand(from,{a:'peak'},known),'peak');
 assert.equal(videoBrand(from,{a:'peak',[p.id]:'glow'},known),'glow');
});
test('what was kept is read back, and nonsense is nothing',()=>{
 assert.deepEqual(readFiling('{"a":"glow","b":3}'),{a:'glow'});assert.deepEqual(readFiling('['),{});assert.deepEqual(readFiling('[1]'),{});assert.deepEqual(readFiling(null),{});
});
