/* Shared web/native product rules. No network, storage, credentials, or platform imports. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LynxrProduct = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const flags = Object.freeze({
    BILLING_LIVE: true, PORTAL_LIVE: true, ONBOARD_LIVE: true,
    TRACKING_LIVE: true, SHOWCASE_APP_LIVE: true, INSIGHTS_APP_LIVE: true,
    COACH_APP_LIVE: false, HOOK_CHECK_APP_LIVE: false,
    ONBOARD_V2_LIVE: true, LINKWALL_LIVE: false, TOUR_LIVE: true,
    TP_ENABLED: false
  });
  function localTestHost(host) {
    if(host==='localhost'||host==='[::1]')return true;
    const parts=host.split('.').map(Number);
    return parts.length===4&&parts.every(x=>Number.isInteger(x)&&x>=0&&x<=255)&&(parts[0]===127||parts[0]===10||parts[0]===192&&parts[1]===168||parts[0]===172&&parts[1]>=16&&parts[1]<=31);
  }
  function writerReleaseAvailable(url,localTest,reviewedRelease) {
    try {const endpoint=new URL(url);return !endpoint.username&&!endpoint.password&&(localTest&&localTestHost(endpoint.hostname)&&['http:','https:'].includes(endpoint.protocol)||reviewedRelease&&endpoint.protocol==='https:');}catch{return false;}
  }
  const socialCapabilities=Object.freeze({
    tiktokInbox:Object.freeze({enabled:false,label:'Upload to TikTok inbox',reason:'TikTok account connection and inbox upload are unavailable in this build. Use the iOS share sheet and finish in TikTok.'}),
    tiktokDirect:Object.freeze({enabled:false,label:'Publish directly to TikTok',reason:'Direct TikTok publishing is unavailable. Choose privacy and finish posting in TikTok.'}),
    instagramPublish:Object.freeze({enabled:false,label:'Publish with Instagram API',reason:'Instagram professional account connection and API publishing are unavailable in this build. Share the video and finish in Instagram.'})
  });
  function socialAvailability(destination){
    return destination==='tiktok'?[socialCapabilities.tiktokInbox,socialCapabilities.tiktokDirect]:destination==='instagram'?[socialCapabilities.instagramPublish]:[];
  }
  const clone = value => JSON.parse(JSON.stringify(value));
  function normalizeEditText(value) { return (value || '').replace(/\s+/g, ' ').trim(); }
  function keepPristine(job) {
    if (!job.adaptationOrig) job.adaptationOrig = clone(job.adaptation);
  }
  function text(value, max) {
    if (typeof value !== 'string' || value.length > max) throw new Error('Invalid text.');
    return value.trim();
  }
  function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
  function parseAllowance(value) {
    const counts = ['used', 'granted', 'period_days', 'used_24h', 'daily_max'];
    if (!record(value) || counts.some(k => !Number.isSafeInteger(value[k]) || value[k] < 0) ||
        typeof value.plan !== 'string' || !Array.isArray(value.features) || value.features.some(x => typeof x !== 'string') ||
        !(value.next_room_at === null || typeof value.next_room_at === 'string' && Number.isFinite(Date.parse(value.next_room_at)))) {
      throw new Error('The allowance service returned an incompatible response.');
    }
    return clone(value);
  }
  function parsePlan(value) {
    if (!record(value) || typeof value.status !== 'string' ||
        !(value.plan_code === null || typeof value.plan_code === 'string') ||
        typeof value.has_customer !== 'boolean' || !Array.isArray(value.features) ||
        value.features.some(x => typeof x !== 'string') || !record(value.plans)) {
      throw new Error('The subscription service returned an incompatible response.');
    }
    for (const p of Object.values(value.plans)) {
      if (!record(p) || ['granted','period_days','daily_max'].some(k => !Number.isSafeInteger(p[k]) || p[k] < 0) ||
          typeof p.label !== 'string' || typeof p.for_sale !== 'boolean' || !Array.isArray(p.features) ||
          p.features.some(x => typeof x !== 'string')) throw new Error('Incompatible subscription plan.');
    }
    return clone(value);
  }
  function allowanceState(value) {
    const a = parseAllowance(value);
    const daily = a.daily_max > 0 && a.used_24h >= a.daily_max;
    return { remaining: Math.max(0, a.granted - a.used), blocked: daily || a.used >= a.granted,
      reason: daily ? 'daily' : a.used >= a.granted ? 'window' : null };
  }
  /** Narrow mutations over the existing web JSON. No IDs/worker fields supplied by form input. */
  function mutateCreator(data, command, now) {
    if (!record(data) || !record(command) || typeof now !== 'string' || !Number.isFinite(Date.parse(now))) throw new Error('Invalid update.');
    const next = clone(data);
    if (command.kind === 'profile') {
      next.name = text(command.name, 120); return next;
    }
    if (command.kind === 'brand') {
      if (typeof command.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(command.id)) throw new Error('Invalid brand identity.');
      const brands = Array.isArray(next.brands) ? next.brands : [];
      const existing = brands.find(b => b && b.id === command.id);
      if (command.create === true && existing) throw new Error('Brand already exists.');
      if (command.create !== true && !existing) throw new Error('Brand no longer exists. Refresh before editing.');
      const update = { ...(existing || {}), id: command.id };
      const allowed = ['name','site','description','objective','niche'];
      if (!record(command.fields) || Object.keys(command.fields).some(k => !allowed.includes(k))) throw new Error('Unsupported brand field.');
      for (const [k,v] of Object.entries(command.fields)) update[k] = text(v, k === 'name' ? 120 : 4000);
      if (!update.name) throw new Error('Give this brand a name.');
      next.brands = existing ? brands.map(b => b === existing ? update : b) : [...brands, update];
      return next;
    }
    if (command.kind === 'script') {
      const job = (next.adaptations || []).find(a => a && a.id === command.id);
      if (!job || job.status !== 'done' || !job.brandId || !record(job.adaptation)) throw new Error('Only completed cloud brand scripts can be edited.');
      if (!record(command.adaptation) || Object.keys(command.adaptation).some(k => !['hook','cta','caption','beats'].includes(k))) throw new Error('Unsupported script field.');
      keepPristine(job);
      for (const [key,value] of Object.entries(command.adaptation)) {
        if (key !== 'beats') { job.adaptation[key] = normalizeEditText(text(value, 20000)); continue; }
        if (!Array.isArray(value) || value.length !== (job.adaptation.beats || []).length) throw new Error('Beat structure changed. Refresh before editing.');
        job.adaptation.beats = value.map((beat,index) => {
          if (!record(beat) || Object.keys(beat).some(k => !['say','do','show'].includes(k))) throw new Error('Unsupported beat field.');
          const original = job.adaptation.beats[index];
          const result = { ...original };
          for (const [k,v] of Object.entries(beat)) result[k] = normalizeEditText(text(v,20000));
          return result;
        });
      }
      job.editedAt = now;
      return next;
    }
    throw new Error('Unsupported creator update.');
  }
  function hasOriginalScript(a) {
    const src = a && a.source || {}, segments = (src.script || {}).segments;
    return Array.isArray(segments) && segments.length > 0 || Array.isArray(src.shots) && src.shots.length > 0;
  }
  function originalScript(a) {
    if (!a || a.status !== 'done' || !hasOriginalScript(a)) return null;
    return {...a, brandId:null, brandName:undefined, adaptation:undefined, recordingVersion:'original', title:a.source.title || a.title || 'Original script'};
  }
  function canRecordScript(a) {
    if (!a || a.status !== 'done') return false;
    const content = value => typeof value === 'string' && value.trim().length > 0;
    const ad = a.adaptation;
    if (a.brandId || (ad && !a.source))
      return !!ad && (content(ad.hook) || content(ad.cta) ||
        Array.isArray(ad.beats) && ad.beats.some(b => b && [b.say,b.do,b.show].some(content)));
    const source = a.source || {}, script = source.script || {};
    return content(script.text) || Array.isArray(script.segments) && script.segments.some(s => s && content(s[2])) ||
      Array.isArray(source.shots) && source.shots.some(s => s && [s.visual,s.onscreen_text].some(content));
  }
  function recordingLink(id, original = false) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) return null;
    return 'lynxr-mobile://record/' + id + (original ? '?version=original' : '');
  }
  function recordingIntent(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'lynxr-mobile:' || url.hostname !== 'record' || url.username || url.password || url.port || url.hash) return null;
      if (url.search && (url.searchParams.getAll('version').length !== 1 || url.searchParams.get('version') !== 'original' || [...url.searchParams.keys()].some(k=>k!=='version'))) return null;
      const id = url.pathname.slice(1);
      return recordingLink(id) ? {id,original:!!url.search} : null;
    } catch { return null; }
  }
  function recordingScriptId(raw) { return recordingIntent(raw)?.id || null; }
  function generationLinkShape(raw) {
    const IG_CODE_MIN = 10, TT_SHORT_MIN = 9;   // measured: see link_shape()
    const IG_POST = ["p", "reel", "reels", "tv"];
    const IG_RESERVED = ["share", "stories", "explore", "accounts", "direct"];
    let u;
    try { u = new URL(String(raw).includes("://") ? raw : "https://" + raw); } catch { return "page"; }
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    const segs = u.pathname.split("/").filter(Boolean);
    if (host === "instagram.com") {
      if (!segs.length || IG_RESERVED.includes(segs[0])) return "page";
      let code;
      if (IG_POST.includes(segs[0])) {
        if (segs.length < 2) return "page";
        code = segs[1];
      } else if (segs.length >= 3 && IG_POST.includes(segs[1])) {
        code = segs[2];
      } else return "profile";
      if (code === "audio" || !/^[A-Za-z0-9_-]+$/.test(code)) return "page";
      return code.length < IG_CODE_MIN ? "cut_off" : "ok";
    }
    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
      const code = segs[0] || "";
      if (!/^[A-Za-z0-9]+$/.test(code)) return "page";
      return code.length < TT_SHORT_MIN ? "cut_off" : "ok";
    }
    if (host === "tiktok.com") {
      if (!segs.length) return "page";
      if (segs[0] === "t") {
        const code = segs[1] || "";
        if (!/^[A-Za-z0-9]+$/.test(code)) return "page";
        return code.length < TT_SHORT_MIN ? "cut_off" : "ok";
      }
      if (segs[0].startsWith("@")) {
        if (segs.length === 1) return "profile";
        if (segs[1] === "video") {
          const id = segs[2] || "";
          if (/^[0-9]{19,20}$/.test(id)) return "ok";   // every id since 2016 (unix-seconds top bits)
          if (/^[0-9]{0,18}$/.test(id)) return "cut_off";
          return "page";
        }
        if (segs[1] === "photo") return "photo";
      }
      return "page";
    }
    return "page";
  }
  /** URL-only intake. Never fetches a page or resolves a provider redirect. */
  function generationVideoUrl(raw) {
    if (typeof raw !== 'string' || raw.trim().length > 4096) throw new Error('Paste a single Instagram or TikTok video link.');
    let input = raw.trim();
    if (/^(?:(?:www|m|vm|vt)\.)?(?:instagram|tiktok)\.com\//i.test(input)) input = 'https://' + input;
    const matches = input.match(/https?:\/\/[^\s<>]+/gi) || [];
    if (matches.length !== 1 || (input.match(/https?:\/\//gi)||[]).length!==1) throw new Error('Paste a single Instagram or TikTok video link.');
    const u = new URL(matches[0].replace(/[.,!?;:'")\]}]+$/, ''));
    if (u.username || u.password || u.port || !['https:','http:'].includes(u.protocol)) throw new Error('Unsupported video link.');
    const host = u.hostname.toLowerCase();
    const accepted = ['instagram.com','www.instagram.com','m.instagram.com','tiktok.com','www.tiktok.com','m.tiktok.com','vm.tiktok.com','vt.tiktok.com'];
    if (!accepted.includes(host) || generationLinkShape(u.href)!=='ok') throw new Error('Use a complete Instagram post/Reel or TikTok video/share link. Profiles and cut-off links aren’t supported.');
    const segments = u.pathname.split('/').filter(Boolean);
    if (['instagram.com','www.instagram.com','m.instagram.com'].includes(host)) {
      const index = ['p','reel','reels','tv'].includes(segments[0]) ? 1 : 2;
      return 'https://www.instagram.com/reel/' + segments[index] + '/';
    }
    if (host==='vm.tiktok.com' || host==='vt.tiktok.com') return 'https://' + host + '/' + segments[0] + '/';
    if (segments[0]==='t') return 'https://www.tiktok.com/t/' + segments[1] + '/';
    return 'https://www.tiktok.com/' + segments[0] + '/video/' + segments[2];
  }
  const generationConsentText = 'I own or have permission to use this content and brand. I agree to send this link, extracted video/audio and brand details to Lynxr’s processing providers, including Anthropic, to generate a script. I’ll review the result for accuracy and rights before using it.';
  function attributionCode(brandName, random = Math.random) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let tail = '';
    for (let i=0;i<4;i++) tail += abc[Math.floor(random()*abc.length)];
    const head = String(brandName || 'LYNX').toUpperCase().replace(/[^A-Z]/g,'').slice(0,4) || 'LYNX';
    return head + tail;
  }
  function queueCreatorGeneration(document, request, now) {
    if (!record(document) || !record(request) || typeof request.id !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(request.id) || request.consent !== true ||
        typeof now !== 'string' || !Number.isFinite(Date.parse(now))) throw new Error('Review the source, brand and processing consent before submitting.');
    for (const key of ['brands','adaptations','library','trash'])
      if (document[key] != null && !Array.isArray(document[key])) throw new Error('Your cloud workspace has an incompatible collection. Refresh before submitting.');
    for (const key of ['brands','adaptations','library','trash']) {
      const items=document[key] || [];
      if (items.some(item=>!record(item) || typeof item.id!=='string' || !item.id) || new Set(items.map(item=>item.id)).size!==items.length)
        throw new Error('Your cloud workspace contains missing or duplicate identifiers. Review it before submitting; existing data has been retained.');
    }
    if (!(request.brandId===null || typeof request.brandId==='string')) throw new Error('Choose one of your cloud brands.');
    const url = generationVideoUrl(request.url), brandId = request.brandId || null;
    if (brandId !== null && typeof brandId !== 'string') throw new Error('Choose one of your cloud brands.');
    const brand = (Array.isArray(document.brands) ? document.brands : []).find(b=>b && b.id===brandId);
    if (brandId && (!brand || typeof brand.name !== 'string' || !brand.name.trim())) throw new Error('This brand is no longer in your cloud workspace. Refresh and choose an owned brand.');
    const jobs = Array.isArray(document.adaptations) ? document.adaptations : [];
    const prior = [...jobs,...(Array.isArray(document.trash) ? document.trash : [])].find(a=>a && a.id===request.id);
    if (prior) {
      const stamp = prior.generationRequest;
      if (!stamp || stamp.version!==1 || stamp.url!==url || stamp.brandId!==brandId) throw new Error('This saved request ID belongs to a different submission. Your pending request has been retained.');
      if (!jobs.includes(prior)) throw new Error('This request was accepted and moved to Trash. Restore it in the web library before recovering it. Your pending request remains on this device.');
      return {data:clone(document),id:prior.id,created:false};
    }
    const duplicate = jobs.find(a=>{
      if (!a || (a.brandId || null)!==brandId || a.status==='error') return false;
      try { return generationVideoUrl(a.sourceUrl)===url; } catch { return false; }
    });
    if (duplicate) return {data:clone(document),id:duplicate.id,created:false};
    const library = Array.isArray(document.library) ? document.library : [];
    const matches = item=>{try {return generationVideoUrl(item.url)===url;}catch{return false;}};
    let item = request.libraryId ? library.find(x=>x && x.id===request.libraryId) : library.find(x=>x && matches(x));
    if (request.libraryId && (!item || !matches(item))) throw new Error('This source is not in your current cloud library. Refresh before submitting.');
    const data = clone(document);
    if (!item) {
      const id = 'source-' + request.id;
      if (library.some(x=>x && x.id===id)) throw new Error('This library identifier is already in use.');
      const parsed = new URL(url);
      item = {id,url,canon:parsed.hostname.replace(/^www\./,'')+parsed.pathname.replace(/\/+$/,''),platform:parsed.hostname.includes('instagram') ? 'Instagram':'TikTok',brandId,addedAt:now,title:''};
      data.library = [item,...clone(library)];
    }
    data.adaptations = [{id:request.id,libraryId:item.id,sourceUrl:url,brandId,brandName:brand ? brand.name : '',
      title:typeof request.title==='string' ? request.title.trim().slice(0,500) : '',status:'queued',addedAt:now,
      code:attributionCode(brand ? brand.name : 'LYNX'),generationRequest:{version:1,url,brandId,consent:'content-processing-v1',consentedAt:now}},...clone(jobs)];
    return {data,id:request.id,created:true};
  }
  class CreatorRevisionConflict extends Error {
    constructor() { super('Your cloud workspace changed. Your local changes are retained for review.'); this.name = 'CreatorRevisionConflict'; }
  }
  const missing = Symbol('missing');
  function same(a,b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && same(a[k],b[k]));
  }
  function mergeRevision(base,local,remote) {
    if (same(local,base)) return remote;
    if (same(remote,base) || same(local,remote)) return local;
    if ([base,local,remote].every(record)) {
      const entries = [];
      for (const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])) {
        const value = mergeRevision(...[base,local,remote].map(v=>Object.hasOwn(v,key) ? v[key] : missing));
        if (value !== missing) entries.push([key,value]);
      }
      return Object.fromEntries(entries);
    }
    if ([base,local,remote].every(Array.isArray) && [base,local,remote].every(a=>
      a.every(v=>record(v) && typeof v.id === 'string' && v.id.length) && new Set(a.map(v=>v.id)).size === a.length)) {
      const maps = [base,local,remote].map(a=>new Map(a.map(v=>[v.id,v]))), values = new Map();
      for (const id of new Set([...maps[0].keys(),...maps[1].keys(),...maps[2].keys()])) {
        const value = mergeRevision(...maps.map(m=>m.has(id) ? m.get(id) : missing));
        if (value !== missing) values.set(id,value);
      }
      const retained = base.map(v=>v.id).filter(id=>values.has(id));
      const order = a=>a.map(v=>v.id).filter(id=>retained.includes(id));
      const lo = order(local), ro = order(remote);
      const lc = !same(lo,retained), rc = !same(ro,retained);
      if (lc && rc && !same(lo,ro)) throw new CreatorRevisionConflict();
      const primary = lc ? local : remote, secondary = lc ? remote : local;
      const ids = primary.map(v=>v.id).filter(id=>values.has(id));
      for (let i=secondary.length-1;i>=0;i--) {
        const id = secondary[i].id;
        if (!values.has(id) || ids.includes(id)) continue;
        const next = secondary.slice(i+1).find(v=>ids.includes(v.id));
        ids.splice(next ? ids.indexOf(next.id) : ids.length,0,id);
      }
      return ids.map(id=>values.get(id));
    }
    throw new CreatorRevisionConflict();
  }
  function mergeCreatorRevision(base,local,remote) {
    if (![base,local,remote].every(record)) throw new CreatorRevisionConflict();
    // This JSON clock is informational. Only the database timestamp fences writes.
    const withoutClock = v=>Object.fromEntries(Object.entries(v).filter(([k])=>k!=='updatedAt'));
    const result = mergeRevision(...[base,local,remote].map(withoutClock));
    return clone(Object.fromEntries([...Object.entries(result), ...(Object.hasOwn(remote,'updatedAt') ? [['updatedAt',remote.updatedAt]] : [])]));
  }
  function feedbackEnvelope(input) {
    if (!input || input.consent !== true) throw new Error('Confirm sending this feedback.');
    const categories = ['rating','correction','bug','request','general','billing','account'];
    if (!categories.includes(input.category)) throw new Error('Choose a feedback type.');
    const message = typeof input.message === 'string' ? input.message.trim() : '';
    if (!message || message.length > 2000) throw new Error('Write 1–2000 characters.');
    const result = { version: 1, category: input.category, message, consent: true };
    if (input.category === 'rating') {
      if (![1,2,3,4,5].includes(input.rating)) throw new Error('Choose a rating from 1 to 5.');
      result.rating = input.rating;
    }
    if (input.includeContext === true) {
      const raw = input.context || {}, context = {};
      for (const [key, values] of Object.entries({stage:['script','record','edit','export','settings'],platform:['ios','web']})) {
        if (values.includes(raw[key])) context[key] = raw[key];
      }
      for (const key of ['appVersion','build','generationId','modelVersion']) {
        if (typeof raw[key] === 'string' && !/^(sb_|eyJ|sk[-_]|Bearer|phc_)/i.test(raw[key]) && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(raw[key])) context[key] = raw[key];
      }
      result.context = context;
    }
    return result;
  }
  return Object.freeze({ feedbackEnvelope, socialCapabilities, socialAvailability, localTestHost, writerReleaseAvailable, generationLinkShape, generationConsentText, generationVideoUrl, attributionCode, queueCreatorGeneration, mergeCreatorRevision, CreatorRevisionConflict, canRecordScript, hasOriginalScript, originalScript, recordingLink, recordingIntent, recordingScriptId, flags, normalizeEditText, keepPristine, parseAllowance, parsePlan, allowanceState, mutateCreator });
});
