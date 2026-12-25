// Invented configuration only; no environment files, provider or Supabase access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tiktokCredentials} from './_shared/tiktok-config.ts';
const resolve=env=>tiktokCredentials(name=>env[name]);
const failure=error=>error?.kind==='configuration' && !/FIXTURE/.test(error.message);
test('canonical pair wins as one namespace even when legacy aliases are stale',()=>{
  assert.deepEqual(resolve({TT_CLIENT_KEY:'canonical-key-FIXTURE',TT_CLIENT_SECRET:'canonical-secret-FIXTURE',TIKTOK_CLIENT_KEY:'old-FIXTURE',tiktok_client_secret:'old-secret-FIXTURE'}),{clientKey:'canonical-key-FIXTURE',clientSecret:'canonical-secret-FIXTURE'});
});
test('observed mixed casing and explicit all-lower/all-upper aliases are supported',()=>{
  for(const key of ['TIKTOK_CLIENT_KEY','tiktok_client_key'])for(const secret of ['TIKTOK_CLIENT_SECRET','tiktok_client_secret']){
    assert.deepEqual(resolve({[key]:'key-FIXTURE',[secret]:'secret-FIXTURE'}),{clientKey:'key-FIXTURE',clientSecret:'secret-FIXTURE'});
  }
});
test('partial canonical configuration never borrows an alias counterpart',()=>{
  for(const canonical of [{TT_CLIENT_KEY:'key-FIXTURE'},{TT_CLIENT_SECRET:'secret-FIXTURE'}])assert.throws(()=>resolve({...canonical,TIKTOK_CLIENT_KEY:'other-FIXTURE',tiktok_client_secret:'other-secret-FIXTURE'}),failure);
});
test('ambiguous aliases are refused rather than silently choosing an app',()=>{
  assert.throws(()=>resolve({TIKTOK_CLIENT_KEY:'a-FIXTURE',tiktok_client_key:'b-FIXTURE',tiktok_client_secret:'secret-FIXTURE'}),failure);
  assert.throws(()=>resolve({TIKTOK_CLIENT_KEY:'key-FIXTURE',tiktok_client_secret:'a-FIXTURE',TIKTOK_CLIENT_SECRET:'b-FIXTURE'}),failure);
});
test('identical aliases are accepted and surrounding whitespace follows existing configuration behavior',()=>{
  assert.deepEqual(resolve({TIKTOK_CLIENT_KEY:' key-FIXTURE ',tiktok_client_key:'key-FIXTURE',tiktok_client_secret:' secret-FIXTURE ',TIKTOK_CLIENT_SECRET:'secret-FIXTURE'}),{clientKey:'key-FIXTURE',clientSecret:'secret-FIXTURE'});
});
test('missing, empty, control-character and oversized credentials fail with a fixed safe category',()=>{
  for(const env of [{},{TIKTOK_CLIENT_KEY:'key-FIXTURE'},{tiktok_client_secret:'secret-FIXTURE'},{TT_CLIENT_KEY:' ',TT_CLIENT_SECRET:''},{TT_CLIENT_KEY:'key\nFIXTURE',TT_CLIENT_SECRET:'secret-FIXTURE'},{TT_CLIENT_KEY:'k'.repeat(257),TT_CLIENT_SECRET:'secret-FIXTURE'},{TT_CLIENT_KEY:'key-FIXTURE',TT_CLIENT_SECRET:'s'.repeat(1025)}])assert.throws(()=>resolve(env),failure);
});
