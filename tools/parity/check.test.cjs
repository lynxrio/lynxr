const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const C=require('./check.cjs');
function fixture() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lynxr-parity-'));
  const registry=JSON.parse(fs.readFileSync(path.join(C.root,'docs/parity/registry.json')));
  const contracts=JSON.parse(fs.readFileSync(path.join(C.root,'shared/contracts.json')));
  const files=['mobile/src/publishing.ts','mobile/src/PublishSheet.tsx','campaign-ui.js','mobile/src/video-url.ts','mobile/src/product-api.ts','mobile/src/auth-link.ts','app.js','shared/auth.js','mobile/src/google-auth.ts','mobile/src/native-auth.ts','creator.js','index.html','app.css','shared/product.js','shared/contracts.json','shared/design-tokens.json','docs/parity/registry.json','mobile/src/theme.ts','mobile/src/product-features.ts',...Object.keys(registry.pages),...Object.keys(registry.nativeScreens),...Object.values(contracts.rpc).map(x=>x.source)];
  for(const p of new Set(files)){const out=path.join(dir,p);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(C.root,p),out);}
  return dir;
}
function change(file,fn,pattern) {
  const dir=fixture();
  try {const p=path.join(dir,file);fs.writeFileSync(p,fn(fs.readFileSync(p,'utf8')));assert.ok(C.audit(dir).some(e=>pattern.test(e)),C.audit(dir).join('\n'));}
  finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('current reviewed product is coherent',()=>assert.deepEqual(C.audit(),[]));
test('new creator feature route requires parity classification',()=>change('creator.js',s=>s+'\n go({kind: "new-intelligence"});',/view inventory/));
test('a changed native screen cannot reuse an old loading/error/empty review',()=>change('mobile/app/sign-in.tsx',s=>s.replace('Signing in…','Wait'),/UI-state review/));
test('missing state evidence is rejected even if source hash is unchanged',()=>change('docs/parity/registry.json',s=>{const x=JSON.parse(s);delete x.nativeScreens['mobile/app/sign-in.tsx'].states.error;return JSON.stringify(x);},/Missing error/));
test('divergent web switch is detected',()=>change('creator.js',s=>s.replace('const BILLING_LIVE = LynxrProduct.flags.BILLING_LIVE','const BILLING_LIVE = false'),/Divergent web feature/));
test('web CSS drift needs new shared token evidence',()=>change('app.css',s=>s+'\n:root { --bg: #000000; }',/design tokens/));
test('RPC signature break is detected',()=>change('supabase/billing.sql',s=>s.replace('function public.my_plan()','function public.my_plan(p_other uuid)'),/API signature/));
test('new public page cannot skip mobile classification',()=>{
 const dir=fixture();try{fs.mkdirSync(path.join(dir,'new-product'));fs.writeFileSync(path.join(dir,'new-product/index.html'),'<h1>New</h1>');assert.ok(C.audit(dir).some(e=>e.includes('New web page')));}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('impact assessment is tied to exact changed product bytes and PR base',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lynxr-impact-'));
 const git=(...args)=>cp.execFileSync('git',['-C',dir,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 try {
  git('init');git('config','user.email','test@example.invalid');git('config','user.name','Local test');
  fs.writeFileSync(path.join(dir,'creator.js'),'old');git('add','.');git('commit','-m','base');const base=git('rev-parse','HEAD');
  fs.writeFileSync(path.join(dir,'creator.js'),'new');git('add','.');
  assert.ok(C.impact(dir,base).length);
  fs.mkdirSync(path.join(dir,'docs/parity/assessments'),{recursive:true});
  const review={base,summary:'Explicitly review this product change for both platforms.',mobileImpact:'Native behavior follows this reviewed product change and errors.',owner:'engineering',releaseGate:'paired tests',features:['scripts'],files:{'creator.js':C.sha('new')}};
  fs.writeFileSync(path.join(dir,'docs/parity/assessments/test.json'),JSON.stringify(review));git('add','.');
  assert.deepEqual(C.impact(dir,base),[]);
  review.files['creator.js']={sha256:C.sha('new')};
  fs.writeFileSync(path.join(dir,'docs/parity/assessments/test.json'),JSON.stringify(review));git('add','.');
  assert.deepEqual(C.impact(dir,base),[]);
  fs.writeFileSync(path.join(dir,'creator.js'),'changed again');assert.ok(C.impact(dir,base).length);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('web provider drift cannot bypass shared Auth',()=>change('creator.js',s=>s.replace('const OAUTH_ON = LynxrAuth.providers;','const OAUTH_ON = {google:false};'),/Web Auth/));

test('native handoff cannot drift from shared intent validation',()=>change('mobile/src/auth-link.ts',s=>s.replace('recordingIntent(path)','recordingIntent(\"lynxr-mobile://record/constant\")'),/recording handoff/));

test('native generation intake cannot replace the shared URL policy',()=>change('mobile/src/video-url.ts',s=>s.replace('generationVideoUrl as videoUrl','aDifferentPolicy as videoUrl'),/shared source\/queue/));
test('web queue cannot diverge from the native shared submission contract',()=>change('creator.js',s=>s.replace('LynxrProduct.queueCreatorGeneration','localQueue'),/shared source\/queue/));

test('web campaign extraction cannot diverge from the native shared contract',()=>change('campaign-ui.js',s=>s.replace('LynxrCampaign.analyzeBrief','localEmailClassifier'),/shared extraction/));
test('native template saving cannot silently move to another generation service',()=>change('mobile/src/product-api.ts',s=>s.replace('createCampaignScript(','unreviewedCampaignQueue('),/shared extraction/));

test('web social API availability cannot diverge from native policy',()=>change('creator.js',s=>s.replace('Object.values(LynxrProduct.socialCapabilities)','Object.values(unreviewedPublishingFlags)'),/shared official publishing/));
