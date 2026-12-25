import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
function generate(existing:boolean){
 let callback:any;const writes=new Map<string,any>();
 const project:any={pbxTargetByName:()=>existing?{buildConfigurationList:'list'}:null,findTargetKey:()=> 'target',addTarget:()=>({uuid:'target',pbxNativeTarget:{buildConfigurationList:'list'}}),addBuildPhase:()=>{},pbxXCBuildConfigurationSection:()=>settings,pbxXCConfigurationList:()=>({list:{buildConfigurations:[{value:'debug'},{value:'release'}]}})};
 const settings={debug:{buildSettings:{CURRENT_PROJECT_VERSION:'1',MARKETING_VERSION:'1.0.0'}},release:{buildSettings:{CURRENT_PROJECT_VERSION:'1',MARKETING_VERSION:'1.0.0'}}};
 const context:any={module:{exports:{}},__dirname:path.resolve('plugins'),process:{env:{}},require:(name:string)=>{
  if(name==='@expo/config-plugins')return {withEntitlementsPlist:(c:any,fn:any)=>{c.entitlements=fn({modResults:{'com.apple.security.application-groups':['group.existing']}}).modResults;return c;},withInfoPlist:(c:any,fn:any)=>{c.info=fn({modResults:{}}).modResults;return c;},withXcodeProject:(c:any,fn:any)=>{callback=fn;return c;}};
  if(name==='fs')return {mkdirSync:()=>{},copyFileSync:()=>{},writeFileSync:(p:string,v:any)=>writes.set(p,v)};
  if(name==='@expo/plist')return {default:{build:(value:any)=>JSON.stringify(value)}};
  return require(name);
 }};
 vm.runInNewContext(readFileSync(new URL('../plugins/with-share-inbox.js',import.meta.url),'utf8'),context);
 const config=context.module.exports({version:'1.0.1',ios:{bundleIdentifier:'io.lynxr.mobile',buildNumber:'25',appleTeamId:'G2JZAB7Q74'}});
 callback({modResults:project,modRequest:{platformProjectRoot:'/fixture/ios'}});
 return {config,settings,plist:JSON.parse([...writes].find(([p])=>p.endsWith('-Info.plist'))![1])};
}
test('Share Extension initial and repeated prebuild follow host identity/version without discarding existing groups',()=>{
 for(const existing of [false,true]){
  const r=generate(existing);assert.equal(r.plist.CFBundleShortVersionString,'1.0.1');assert.equal(r.plist.CFBundleVersion,'25');assert.equal(r.plist.LynxrAppGroup,'group.io.lynxr.mobile.share');
  assert.deepEqual(Array.from(r.config.entitlements['com.apple.security.application-groups']),['group.existing','group.io.lynxr.mobile.share']);
  for(const c of Object.values(r.settings)){assert.equal(c.buildSettings.CURRENT_PROJECT_VERSION,'25');assert.equal(c.buildSettings.MARKETING_VERSION,'1.0.1');assert.equal((c.buildSettings as any).DEVELOPMENT_TEAM,'G2JZAB7Q74');}
 }
});
