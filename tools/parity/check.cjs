#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=(r,p)=>fs.readFileSync(path.join(r,p),'utf8');
const json=(r,p)=>JSON.parse(read(r,p));
function walk(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>
    ['node_modules','ios','android','.git','.build','venv','data','output'].includes(d.name)||d.name.startsWith('.') ? [] :
    d.isDirectory()?walk(path.join(dir,d.name)):[path.join(dir,d.name)]);
}
function routes(source) {
  // Covers route dispatch and navigation declarations, not unrelated data.kind fields.
  return [...new Set([...source.matchAll(/VIEW\.kind\s*===\s*["']([^"']+)["']|go\(\s*\{\s*kind:\s*["']([^"']+)["']/g)].map(m=>m[1]||m[2]))].sort();
}
function relevant(p) {
  return /^(?:[^/]+\.(?:js|css)|index\.html|creator\/|lmg\/|agencyonly\/|creatorsonly\/|shared\/|integrations\/|supabase\/|pipeline\/(?:process_adaptations|creator_revision|fixer|backfill_views_null)\.py|mobile\/(?:app\/|src\/|modules\/|backend\/|metro.config.js|app.config.js|app.json))/.test(p);
}
function audit(r=root) {
  const errors=[];
  function check(ok,message){if(!ok)errors.push(message);}
  const registry=json(r,'docs/parity/registry.json'), web=read(r,'creator.js');
  check(JSON.stringify(routes(web))===JSON.stringify(Object.keys(registry.webViews).sort()),'Web view inventory changed: mobile parity classification required.');
  const html=walk(r).map(p=>path.relative(r,p)).filter(p=>/(^|\/)index\.html$/.test(p)&&!p.startsWith('blog/')).sort();
  check(JSON.stringify(html)===JSON.stringify(Object.keys(registry.pages).sort()),'New web page requires mobile parity classification.');
  for(const row of [...Object.values(registry.webViews),...Object.values(registry.pages)]) {
    check(typeof row.feature==='string'&&typeof row.mobile==='string'&&row.reason?.length>15,'Route classification needs feature, mobile disposition and reason.');
  }
  check(web.includes('const OAUTH_ON = LynxrAuth.providers;') && web.includes('LynxrAuth.requestPasswordReset') && read(r,'app.js').includes('LynxrAuth.requestPasswordReset'),'Web Auth must execute shared providers and password recovery.');
  check(read(r,'mobile/src/google-auth.ts').includes('providers.google') && read(r,'mobile/src/native-auth.ts').includes('requestPasswordReset'),'Native Auth must execute the shared provider and recovery policy.');
  for(const file of Object.keys(registry.pages)) {
    const html=read(r,file);
    for(const script of ['/creator.js?','/app.js?'])if(html.includes(script))check(html.indexOf('/shared/auth.js?')>=0&&html.indexOf('/shared/auth.js?')<html.indexOf(script),'Shared Auth must load before web entry: '+file);
  }
  const shared=require(path.join(r,'shared/product.js'));
  const campaignWeb=read(r,'campaign-ui.js'),campaignNative=read(r,'mobile/app/(creator)/discover.tsx');
  check(campaignWeb.includes('LynxrCampaign.analyzeBrief')&&campaignWeb.includes('LynxrCampaign.confirmCampaign')&&campaignWeb.includes('LynxrCampaign.createCampaignScript')&&
    campaignNative.includes('analyzeBrief(')&&campaignNative.includes('confirmCampaign(')&&read(r,'mobile/src/product-api.ts').includes('createCampaignScript('),
    'Web and native campaigns must execute shared extraction, confirmation and template contracts.');
  for(const file of Object.keys(registry.pages)){
    const html=read(r,file),entry=html.indexOf('/creator.js?');
    if(entry>=0)check(html.indexOf('/shared/campaign.js?')>=0&&html.indexOf('/shared/campaign.js?')<entry&&html.indexOf('/campaign-ui.js?')>=0&&html.indexOf('/campaign-ui.js?')<entry,'Shared campaigns must load before creator.js: '+file);
  }

  check(web.includes('Object.values(LynxrProduct.socialCapabilities)')&&read(r,'mobile/src/publishing.ts').includes('socialAvailability(_destination)')&&read(r,'mobile/src/PublishSheet.tsx').includes('socialAvailability(destination)'), 'Web and native must consume shared official publishing availability; OS sharing is distinct.');
  check(web.includes('LynxrProduct.queueCreatorGeneration') && web.includes('LynxrProduct.generationLinkShape(raw)') &&
    read(r,'mobile/src/video-url.ts').includes('generationVideoUrl as videoUrl') &&
    read(r,'mobile/src/product-api.ts').includes('queueCreatorGeneration') &&
    read(r,'mobile/app/(creator)/create.tsx').includes('productApi(client!, owner)')&&read(r,'mobile/app/(creator)/create.tsx').includes('<CreatorRequest key={owner} owner={owner}/>'),
    'Web and native generation must execute shared source/queue contracts.');
  check(web.includes('LynxrProduct.recordingLink(a.id, asOriginal)') && read(r,'mobile/src/auth-link.ts').includes('recordingIntent(path)'),'Web recording handoff and native routing must execute the same shared contract.');
  check(read(r,'mobile/app/(creator)/scripts/[id].tsx').includes('entries(data).find((entry) => entry.id === id)'),'Recording handoff must resolve the script through the authenticated owner library.');
  for(const name of Object.keys(shared.flags)) {
    check(new RegExp('const '+name+'\\s*=\\s*LynxrProduct.flags.'+name+'\\s*;').test(web),'Divergent web feature switch: '+name);
  }
  check(web.includes('LynxrProduct.keepPristine(a)')&&web.includes('const norm = LynxrProduct.normalizeEditText'),'Web must execute shared script edit rules.');
  // the creator web page (which loaded creator.js after shared/product.js) was retired on 2026-12-22: creators use the iOS app.
  // Any page that still loads creator.js must load shared/product.js first.
  for(const file of walk(r).map(p=>path.relative(r,p)).filter(p=>p.endsWith('.html')&&!p.startsWith('mobile/')&&!p.includes('node_modules'))){
    const h=read(r,file); if(h.includes('/creator.js?'))check(h.indexOf('/shared/product.js?')>=0&&h.indexOf('/shared/product.js?')<h.indexOf('/creator.js?'),'Shared product must load before creator.js: '+file);
  }
  const tokens=json(r,'shared/design-tokens.json');
  check(tokens.webCSSSHA256===sha(read(r,'app.css')),'Web design tokens changed: refresh rendered-token review/provenance.');
  const theme=read(r,'mobile/src/theme.ts');
  check(theme.includes('shared/design-tokens.json')&&theme.includes('tokens.native'),'Native theme must consume shared design tokens.');
  check(read(r,'mobile/src/product-features.ts').includes('shared/product'),'Native product switches must use shared definitions.');
  const screens=walk(path.join(r,'mobile/app')).map(p=>path.relative(r,p)).filter(p=>p.endsWith('.tsx')&&!p.endsWith('_layout.tsx')).sort();
  check(JSON.stringify(screens)===JSON.stringify(Object.keys(registry.nativeScreens).sort()),'Native screen requires loading/error/empty/unavailable review.');
  for(const [file,screen] of Object.entries(registry.nativeScreens)) {
    const source=read(r,file);
    check(screen.sha256===sha(source),'Screen changed without UI-state review: '+file);
    for(const state of ['loading','error','empty','unavailable']) {
      const entry=screen.states[state];
      check(entry&&entry.reason?.length>15&&(entry.notApplicable===true||typeof entry.anchor==='string'&&source.includes(entry.anchor)),'Missing '+state+' state evidence: '+file);
    }
  }
  for(const [name,rpc] of Object.entries(json(r,'shared/contracts.json').rpc)) {
    const sql=read(r,rpc.source);
    const re=new RegExp('create(?:\\s+or\\s+replace)?\\s+function\\s+public\\.'+name+'\\s*\\(([^)]*)\\)\\s*returns\\s+'+rpc.returns+'\\b','ig');
    const matches=[...sql.matchAll(re)];
    check(matches.some(m=>!rpc.args.length&&!m[1].trim()),'API signature incompatible: '+name);
  }
  return errors;
}
function impact(r,base,head='HEAD') {
  const git=(...args)=>cp.execFileSync('git',['-C',r,...args],{encoding:'utf8'}).trim();
  const merge=git('merge-base',base,head);
  const committed=git('diff','--name-only',merge,head).split('\n');
  // Include unstaged/index edits when a developer checks a worktree before commit.
  const pending=head==='HEAD'?git('diff','--name-only','HEAD').split('\n'):[];
  const changed=[...new Set([...committed,...pending])].filter(Boolean);
  const product=changed.filter(relevant);
  if(!product.length)return [];
  const reviews=changed.filter(p=>/^docs\/parity\/assessments\/[^/]+\.json$/.test(p)).map(p=>json(r,p));
  const covered=reviews.filter(a=>a.base===merge&&a.summary?.length>=40&&a.mobileImpact?.length>=40&&a.owner?.length&&a.releaseGate?.length&&a.features?.length);
  return product.filter(p=>!covered.some(a=>(typeof a.files?.[p] === 'string' ? a.files[p] : a.files?.[p]?.sha256)===(fs.existsSync(path.join(r,p))?sha(fs.readFileSync(path.join(r,p))):'deleted'))).map(p=>'Missing current mobile impact assessment (path/hash/base): '+p);
}
if(require.main===module) {
  const index=process.argv.indexOf('--base'), base=index<0?null:process.argv[index+1];
  const errors=[...audit(),...(base?impact(root,base):[])];
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
  else console.log('Parity inventory, UI-state reviews, flags, tokens, contracts'+(base?' and mobile impact':'')+' passed.');
}
module.exports={audit,impact,routes,relevant,sha,root};
