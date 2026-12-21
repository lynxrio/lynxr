import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { screens, isCamera, isPink, delayFor, toggle, stopTake } from '../src/preview/flow';
import { light, dark, fixed } from '../src/preview/theme';

test('preview storyboard and camera boundaries', () => {
  assert.equal(screens.length, 44);
  const pages = screens.map((_, i) => i + 1);
  assert.deepEqual(pages.filter(isCamera), [22, 30, 31, 32, 33, 35, 36]);
  assert.deepEqual(pages.filter(isPink), [10, 11, 23]);
  assert.deepEqual(
    pages.filter((n) => delayFor(n) > 0),
    [2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 26, 27, 28, 30, 31, 32, 35, 37],
  );
  assert.equal(light.ink, dark.ink);
  assert.equal(fixed.white, light.bg);
});
test('preview selection limits, deselection and take progression', () => {
  const current = ['a', 'b', 'c'];
  assert.deepEqual(toggle(current, 'd', 3), current);
  assert.deepEqual(toggle(current, 'b', 3), ['a', 'c']);
  assert.deepEqual(toggle([], 'c'), ['c']);
  assert.deepEqual(stopTake(33, 0), { page: 34, scene: 0 });
  assert.deepEqual(stopTake(36, 2), { page: 36, scene: 3 });
  assert.deepEqual(stopTake(36, 3), { page: 37, scene: 0 });
});
test('preview profile preserves production identity and fails closed on missing release settings', () => {
  const program = `
 const assert=require('node:assert/strict');
 const profile=require('./eas.json').build['testflight-design'];
 Object.assign(process.env,profile.env,{
 EXPO_PUBLIC_SUPABASE_URL:'https://esakjfogplfszievvabi.supabase.co',
 EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
 EAS_BUILD_PROFILE:'testflight-design'
 });
 const resolve=require('./app.config.js');
 const config=require('./app.json').expo;
 const read=()=>resolve({config});
 delete process.env.EXPO_PUBLIC_CREATOR_QUEUE_RELEASE;
 assert.throws(read,/EXPO_PUBLIC_CREATOR_QUEUE_RELEASE/);
 process.env.EXPO_PUBLIC_CREATOR_QUEUE_RELEASE='reviewed-v1';
 for (const value of ['', '23', '0', '24.0','oops']) {
 process.env.LYNXR_PREVIEW_BUILD_NUMBER=value;
 assert.throws(read,/LYNXR_PREVIEW_BUILD_NUMBER/);
 }
 process.env.LYNXR_PREVIEW_BUILD_NUMBER='24';
 assert.equal(read().version,'1.0.1');
 assert.equal(config.version,'1.0');
 assert.equal(read().ios.buildNumber,'24');
 assert.equal(read().ios.appleTeamId,'G2JZAB7Q74');
 assert.equal(read().ios.bundleIdentifier,'io.lynxr.mobile');
 process.env.EAS_BUILD_PROFILE='production';
 assert.throws(read,/testflight-design/);
 delete process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW;
 assert.equal(read().version,config.version);
 assert.equal(read().ios.buildNumber,config.ios.buildNumber);
 `;
  execFileSync(process.execPath, ['-e', program], {
    cwd: new URL('../', import.meta.url),
    env: { NODE_ENV: 'test', PATH: process.env.PATH },
  });
});
