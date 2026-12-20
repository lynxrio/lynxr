/* Shared web feedback contract: envelope validation, parsing, and redacted exports.
   Zero platform/DOM/network imports; works in Node CJS and browser globalThis.LynxrFeedback. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LynxrFeedback = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const CATEGORIES = Object.freeze(['bug', 'correction', 'rating', 'request']);
  const CATEGORY_LABELS = Object.freeze({
    bug: 'Bug report',
    correction: 'User correction',
    rating: 'Generation rating',
    request: 'Feature request',
    legacy: 'Legacy feedback',
  });
  const STATUSES = Object.freeze(['new', 'triaged', 'in_progress', 'resolved', 'wont_fix']);
  const STATUS_LABELS = Object.freeze({
    new: 'New',
    triaged: 'Triaged',
    in_progress: 'In progress',
    resolved: 'Resolved',
    wont_fix: "Won't fix",
  });
  const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'urgent']);
  const ALLOWED_STAGES = Object.freeze(['script', 'record', 'edit', 'export', 'settings', 'library', 'brands', 'plan']);
  const ALLOWED_PLATFORMS = Object.freeze(['ios', 'web']);

  function buildFeedbackEnvelope(input) {
    if (!input || input.consent !== true) throw new Error('Confirm sending this feedback first.');
    if (!CATEGORIES.includes(input.category)) throw new Error('Choose a feedback category.');
    const message = typeof input.message === 'string' ? input.message.trim() : '';
    if (!message || message.length > 2000) throw new Error('Write 1–2000 characters.');
    const result = { version: 1, category: input.category, message, consent: true };
    if (input.category === 'rating') {
      if (![1, 2, 3, 4, 5].includes(input.rating)) throw new Error('Choose a rating from 1 to 5.');
      result.rating = input.rating;
    }
    if (input.includeContext === true) {
      const raw = input.context || {};
      const context = {};
      if (ALLOWED_STAGES.includes(raw.stage)) context.stage = raw.stage;
      if (ALLOWED_PLATFORMS.includes(raw.platform)) context.platform = raw.platform;
      for (const key of ['appVersion', 'build', 'generationId', 'modelVersion']) {
        if (typeof raw[key] === 'string' && !/^(sb_|eyJ|sk[-_]|Bearer|phc_)/i.test(raw[key]) && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(raw[key])) {
          context[key] = raw[key];
        }
      }
      result.context = context;
    }
    return result;
  }

  function parseFeedbackMessage(rawMessage, rowKind, rowCategory) {
    const fallbackKind = rowKind === 'broken' ? 'bug' : (CATEGORIES.includes(rowCategory) ? rowCategory : 'legacy');
    if (typeof rawMessage !== 'string') {
      return { structured: false, category: fallbackKind, message: '', rating: null, context: null, consent: null };
    }
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.version === 1 && CATEGORIES.includes(parsed.category)) {
        const ctx = parsed.context && typeof parsed.context === 'object' && !Array.isArray(parsed.context) ? parsed.context : null;
        return {
          structured: true,
          category: parsed.category,
          message: typeof parsed.message === 'string' ? parsed.message : '',
          rating: parsed.category === 'rating' && [1, 2, 3, 4, 5].includes(parsed.rating) ? parsed.rating : null,
          context: ctx,
          consent: parsed.consent === true,
        };
      }
    } catch { /* plain text legacy report */ }
    return {
      structured: false,
      category: fallbackKind,
      message: rawMessage,
      rating: null,
      context: null,
      consent: null,
    };
  }

  function normalizeFeedbackRow(row) {
    const parsed = parseFeedbackMessage(row?.message, row?.kind, row?.category);
    const status = STATUSES.includes(row?.status) ? row.status : 'new';
    const priority = PRIORITIES.includes(row?.priority) ? row.priority : 'normal';
    const category = CATEGORIES.includes(row?.category) ? row.category : parsed.category;
    return {
      id: typeof row?.id === 'string' ? row.id : '',
      hasCreator: typeof row?.has_creator === 'boolean' ? row.has_creator : Boolean(row?.creator_id),
      email: typeof row?.email === 'string' ? row.email.trim() : '',
      kind: typeof row?.kind === 'string' ? row.kind : 'idea',
      category,
      status,
      priority,
      message: parsed.message,
      rating: parsed.rating,
      context: parsed.context,
      structured: parsed.structured,
      page: typeof row?.page === 'string' ? row.page : '',
      resolutionNote: typeof row?.resolution_note === 'string' ? row.resolution_note : '',
      actionRef: typeof row?.action_ref === 'string' ? row.action_ref : '',
      resolvedAt: row?.resolved_at || null,
      createdAt: row?.created_at || null,
      updatedAt: row?.updated_at || null,
    };
  }

  function redactFeedbackForExport(rows) {
    if (!Array.isArray(rows)) throw new TypeError('Expected an array of feedback rows.');
    const seen = new Set();
    const out = [];
    for (const raw of rows) {
      const n = normalizeFeedbackRow(raw);
      if (!n.id || seen.has(n.id)) continue;
      seen.add(n.id);
      out.push({
        id: n.id,
        category: n.category,
        status: n.status,
        priority: n.priority,
        rating: n.rating,
        stage: n.context?.stage || (n.page ? n.page.replace(/^\/|\/$/g, '') || 'home' : 'unknown'),
        platform: n.context?.platform || 'unknown',
        appVersion: n.context?.appVersion || null,
        build: n.context?.build || null,
        actionRef: n.actionRef || null,
        resolutionNote: n.resolutionNote || null,
        resolvedAt: n.resolvedAt,
        createdAt: n.createdAt,
        messageLength: n.message.length,
        message: n.message,
      });
    }
    return out;
  }

  return Object.freeze({
    CATEGORIES,
    CATEGORY_LABELS,
    STATUSES,
    STATUS_LABELS,
    PRIORITIES,
    ALLOWED_STAGES,
    ALLOWED_PLATFORMS,
    buildFeedbackEnvelope,
    parseFeedbackMessage,
    normalizeFeedbackRow,
    redactFeedbackForExport,
  });
});
