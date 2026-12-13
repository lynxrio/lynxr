import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/contracts';
import { recoverPreviousWorkspace } from '../src/studio/recovery';
function fixture() {
  let user:unknown={id:'production-owner',email:'owner@example.invalid',email_confirmed_at:'2026-12-12T00:00:00Z'};
  const client={auth:{getUser:async()=>({data:{user},error:null})}} as unknown as SupabaseClient<Database>;
  return {client,set user(value:unknown){user=value;}};
}
test('recovery verifies the intended confirmed server identity before copying',async()=>{
 const f=fixture();let copied=0;
 assert.equal(await recoverPreviousWorkspace(f.client,'production-owner','old-owner','owner@example.invalid',async(a,b)=>{assert.equal(a,'production-owner');assert.equal(b,'old-owner');copied++;return 2;}),2);
 assert.equal(copied,1);
});
test('foreign, unconfirmed, absent and stale identities cannot claim local recordings',async()=>{
 for(const user of [null,{id:'production-owner',email:'owner@example.invalid'},{id:'other',email:'owner@example.invalid',email_confirmed_at:'now'},{id:'production-owner',email:'foreign@example.invalid',email_confirmed_at:'now'}]){
  const f=fixture();f.user=user;let copied=false;
  await assert.rejects(recoverPreviousWorkspace(f.client,'production-owner','old-owner','owner@example.invalid',async()=>{copied=true;return 2;}));assert.equal(copied,false);
 }
});
test('account changes after local copy do not deliver the prior account result',async()=>{
 const f=fixture();
 await assert.rejects(recoverPreviousWorkspace(f.client,'production-owner','old-owner','owner@example.invalid',async()=>{f.user=null;return 2;}),/verified account/);
});
