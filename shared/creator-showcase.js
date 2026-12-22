'use strict';
/** Canonical identity deliberately excludes tracking parameters and short-link guesses. */
function videoIdentity(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
 const host=u.hostname.toLowerCase().replace(/^www\./,'');
 if(host==='tiktok.com'){const m=u.pathname.match(/^\/@[^/]+\/video\/(\d+)\/?$/);if(m)return 'tiktok:'+m[1];}
 if(host==='instagram.com'){const m=u.pathname.match(/^\/(?:p|reel|reels|tv)\/([a-zA-Z0-9_-]+)\/?$/);if(m)return 'instagram:'+m[1];}
 if(['tiktok.com','vm.tiktok.com','vt.tiktok.com','instagram.com'].includes(host))return host+u.pathname.replace(/\/$/,'');
 return null;}catch{return null;}
}
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const time=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?Date.parse(s):null;
function showcase({ownerId,observations=[],publications=[],references=[],niches=[],now=Date.now()}){
 if(typeof ownerId!=='string'||!ownerId)throw Error('An account is required.');
 const candidates=[];
 for(const o of observations){
  // Trust boundary: caller must obtain this envelope from an owner-scoped official provider read.
  if(o.ownerId!==ownerId||o.ownership!=='authorized_provider'||!['tiktok_display_v2','instagram_graph_v25'].includes(o.provider)||time(o.observedAt)===null||time(o.observedAt)>now||time(o.publishedAt)===null||time(o.publishedAt)>now)continue;
  const key=videoIdentity(o.url);if(!key||!key.startsWith(o.platform+':'))continue;
  const linked=publications.find(p=>p.ownerId===ownerId&&p.verification==='provider_confirmed'&&typeof p.scriptId==='string'&&typeof p.projectId==='string'&&typeof p.exportId==='string'&&videoIdentity(p.url)===key);
  candidates.push({...o,key,kind:linked?'lynxr':'personal',tier:linked?0:1,publication:linked||null,views:count(o.views),likes:count(o.likes),comments:count(o.comments),shares:count(o.shares)});
 }
 for(const r of references){const key=videoIdentity(r.url);if(!key||r.ownerId!==ownerId)continue;
  const match=Array.isArray(r.niches)&&r.niches.some(n=>niches.includes(n));
  candidates.push({...r,key,kind:match?'niche_reference':'saved_reference',tier:match?2:3,views:null,likes:null,comments:null,shares:null,publication:null});
 }
 // Unknown counts sort after measured zero, never coerce null into a fabricated zero.
 const metric=(a,b,k)=>(b[k]??-1)-(a[k]??-1);
 candidates.sort((a,b)=>a.tier-b.tier||metric(a,b,'views')||metric(a,b,'likes')||metric(a,b,'comments')||metric(a,b,'shares')||(time(b.observedAt)??0)-(time(a.observedAt)??0)||a.key.localeCompare(b.key));
 const seen=new Set();return candidates.filter(v=>{if(seen.has(v.key))return false;seen.add(v.key);return true;}).slice(0,8);
}
module.exports={showcase,videoIdentity};
