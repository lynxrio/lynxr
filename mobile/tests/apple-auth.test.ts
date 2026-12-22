import {test} from 'node:test';import assert from 'node:assert/strict';import {appleFlow} from '../src/apple-auth-flow';
test('native Apple uses hashed nonce and server exchange uses raw nonce; identity fenced',async()=>{
 let i=0,exchanged=false;const signIn=appleFlow({available:async()=>true,random:()=>String(++i),hash:async n=>'hashed'+n,current:async()=>null,credential:async(n,s)=>{assert.equal(n,'hashed1');return {identityToken:'private-token',state:s};},exchange:async(t,n)=>{assert.equal(t,'private-token');assert.equal(n,'1');exchanged=true;}});
 assert.equal(await signIn(),true);assert.equal(exchanged,true);
});
test('Apple cancellation, invalid state and account change never exchange',async()=>{
 for(const scenario of ['cancel','state','owner']){let checks=0,called=false;const run=appleFlow({available:async()=>true,random:()=> 'nonce',hash:async n=>n,current:async()=>++checks>1&&scenario==='owner'?'other':null,credential:async(n,s)=>{if(scenario==='cancel')throw {code:'ERR_REQUEST_CANCELED'};return {identityToken:'private-token',state:scenario==='state'?'wrong':s};},exchange:async()=>{called=true;}});if(scenario==='cancel')assert.equal(await run(),false);else await assert.rejects(run);assert.equal(called,false);}
});
