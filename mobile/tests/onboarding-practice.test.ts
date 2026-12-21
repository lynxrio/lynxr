import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceScript} from '../src/onboarding/practice';
import {openRecordingProject} from '../src/studio/open-project';
import type {Project} from '../src/studio/model';
test('authored onboarding practice creates only one owner-local project and retains actual takes',async()=>{
 const owner='10000000-0000-4000-8000-000000000001';let saved:Project|null=null,count=0;
 const api={list:async()=>saved?[saved]:[],save:async(p:Project)=>{saved=p;count++;return p;}};
 const props={owner,job:practiceScript,title:practiceScript.title!,api,isCurrent:()=>true,id:()=>crypto.randomUUID(),now:'2026-12-21T22:00:00Z'};
 const first=await openRecordingProject(props);assert.equal(first.ownerId,owner);assert.ok(first.shots.length>0);assert.equal(first.takes.length,0);assert.equal(first.exports.length,0);
 const again=await openRecordingProject(props);assert.equal(first.id,again.id);assert.equal(count,1);
 assert.equal(practiceScript.tutorial,true);assert.equal(practiceScript.generationRequest,undefined);
 await assert.rejects(openRecordingProject({...props,isCurrent:()=>false}),/account changed/);
});
