import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
test('distribution configuration requires functional production identity and an explicit build', () => {
 const program = `
 const assert=require('node:assert/strict');
 Object.assign(process.env,{LYNXR_RELEASE:'1',EXPO_PUBLIC_APP_STORE_RELEASE:'1',
 EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW:'0',EXPO_PUBLIC_LOCAL_TEST:'0',EXPO_PUBLIC_POSTHOG_ENABLED:'0',
 LYNXR_DISABLE_SHARE_EXTENSION:'1',EXPO_PUBLIC_CREATOR_QUEUE_RELEASE:'reviewed-v1',
 EXPO_PUBLIC_SUPABASE_URL:'https://esakjfogplfszievvabi.supabase.co',
 EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'});
 const resolve=require('./app.config.js'), config=require('./app.json').expo;
 const read=()=>resolve({config});
 assert.throws(read,/LYNXR_BUILD_NUMBER/);
 process.env.LYNXR_BUILD_NUMBER='25';
 assert.equal(read().version,'1.0.1');
 assert.equal(read().ios.buildNumber,'25');
 assert.equal(read().ios.appleTeamId,'G2JZAB7Q74');
 assert.equal(read().ios.bundleIdentifier,'io.lynxr.mobile');
 assert.deepEqual(read().ios.infoPlist.NSAppTransportSecurity,{NSAllowsArbitraryLoads:false,NSAllowsLocalNetworking:false});
 assert.equal(read().ios.privacyManifests.NSPrivacyTracking,false);
 assert.equal(read().ios.privacyManifests.NSPrivacyCollectedDataTypes.length,8);
 process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW='1';
 assert.throws(read,/EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW/);
 process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW='0';
 process.env.EXPO_PUBLIC_LOCAL_TEST='1';
 assert.throws(read,/EXPO_PUBLIC_LOCAL_TEST/);
 `;
 execFileSync(process.execPath,['-e',program],{cwd:new URL('../',import.meta.url),env:{NODE_ENV:'test',PATH:process.env.PATH}});
});

test('the two privacy lists say the same, and nothing in them is for tracking', () => {
  const listed = JSON.parse(readFileSync('app.json', 'utf8')).expo.ios.privacyManifests.NSPrivacyCollectedDataTypes as { NSPrivacyCollectedDataType: string; NSPrivacyCollectedDataTypeTracking: boolean }[];
  const names = [...readFileSync('PrivacyInfo.xcprivacy', 'utf8').matchAll(/<string>(NSPrivacyCollectedDataType\w+)<\/string>/g)].map((x) => x[1]);
  assert.deepEqual(names, listed.map((x) => x.NSPrivacyCollectedDataType));
  assert.ok(names.includes('NSPrivacyCollectedDataTypeDeviceID'));
  assert.ok(listed.every((x) => x.NSPrivacyCollectedDataTypeTracking === false));
});
