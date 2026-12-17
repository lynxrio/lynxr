import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteCloudAccount} from '../src/delete-account';
test('account deletion pins verified identity, rejects mismatch and billing guard',async()=>{
 const user={id:'owner',is_anonymous:false};let header='';let calls=0;let switched=false;let billing=false;
 const fake={auth:{getSession:async()=>({data:{session:{user:switched?{id:'other'}:user,access_token:'synthetic-not-a-real-token'}}}),getUser:async(token:string)=>{assert.equal(token,'synthetic-not-a-real-token');return {data:{user}};}},rpc:(name:string)=>{assert.equal(name,'delete_own_account');calls++;return {setHeader:(key:string,value:string)=>{assert.equal(key,'Authorization');header=value;return Promise.resolve({error:billing?{message:'active_subscription'}:null});}};}};
 await deleteCloudAccount(fake as never,'owner');assert.equal(header,'Bearer synthetic-not-a-real-token');assert.equal(calls,1);
 switched=true;await assert.rejects(deleteCloudAccount(fake as never,'owner'),/account changed/);assert.equal(calls,1);
 switched=false;billing=true;await assert.rejects(deleteCloudAccount(fake as never,'owner'),/Cancel your existing subscription/);
});

test('a switch during verification keeps the original deletion token pinned and fences cleanup',async()=>{
 let switched=false;let pinned='';
 const fake={auth:{getSession:async()=>({data:{session:{user:{id:switched?'other':'owner'},access_token:'original-test-token'}}}),getUser:async()=>{switched=true;return {data:{user:{id:'owner'}}};}},rpc:()=>({setHeader:(_key:string,value:string)=>{pinned=value;return Promise.resolve({error:null});}})};
 await assert.rejects(deleteCloudAccount(fake as never,'owner'),/current account was not changed/);
 assert.equal(pinned,'Bearer original-test-token');
});
