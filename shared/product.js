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
    ONBOARD_V2_LIVE: true, LINKWALL_LIVE: true, TOUR_LIVE: true,
    TP_ENABLED: false
  });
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
  return Object.freeze({ canRecordScript, hasOriginalScript, originalScript, recordingLink, recordingIntent, recordingScriptId, flags, normalizeEditText, keepPristine, parseAllowance, parsePlan, allowanceState, mutateCreator });
});
