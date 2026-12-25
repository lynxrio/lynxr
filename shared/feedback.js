/* Shared web feedback contract: envelope validation, parsing, and redacted exports.
   Zero platform/DOM/network imports; works in Node CJS and browser globalThis.LynxrFeedback. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LynxrFeedback = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const CATEGORIES = Object.freeze(['bug', 'correction', 'rating', 'request', 'general', 'billing', 'account']);
  const CATEGORY_LABELS = Object.freeze({
    bug: 'Bug report',
    correction: 'User correction',
    rating: 'Generation rating',
    request: 'Feature request',
    general: 'General feedback',
    billing: 'Billing issue',
    account: 'Account issue',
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
      consent: parsed.consent,
      page: typeof row?.page === 'string' ? row.page : '',
      resolutionNote: typeof row?.resolution_note === 'string' ? row.resolution_note : '',
      actionRef: typeof row?.action_ref === 'string' ? row.action_ref : '',
      resolvedAt: row?.resolved_at || null,
      createdAt: row?.created_at || null,
      updatedAt: row?.updated_at || null,
      revision: Number.isSafeInteger(row?.revision) && row.revision > 0 ? row.revision : null,
      assignedTo: uuid(row?.assigned_to) ? row.assigned_to : null,
      relatedTo: uuid(row?.related_to) ? row.related_to : null,
    };
  }

  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  function normalizeAssignees(input) {
    if (!Array.isArray(input) || input.length > 200) throw Error('Staff assignment is unavailable. Your edits are retained.');
    const seen = new Set();
    return input.map(row => {
      if (!uuid(row?.id) || seen.has(row.id) || typeof row.label !== 'string' || !row.label.trim() || row.label.length > 80) throw Error('Staff assignment is unavailable. Your edits are retained.');
      seen.add(row.id);
      return {id:row.id,label:row.label.trim()};
    });
  }
  function triageUpdate(row, draft) {
    if (!uuid(row?.id) || !Number.isSafeInteger(draft?.revision) || draft.revision < 1) throw Error('Refresh this report before editing. Your draft is retained.');
    if (!STATUSES.includes(draft.status) || !PRIORITIES.includes(draft.priority)) throw Error('Choose a valid status and priority.');
    const note = typeof draft.resolutionNote === 'string' ? draft.resolutionNote : '';
    const ref = typeof draft.actionRef === 'string' ? draft.actionRef : '';
    if (note.length > 2000 || ref.length > 200) throw Error('Internal note or reference is too long.');
    const assigned = draft.assignedTo || null, related = draft.relatedTo || null;
    if (assigned !== null && !uuid(assigned) || related !== null && (!uuid(related) || related === row.id)) throw Error('Choose a staff member and a different report UUID.');
    return {p_id:row.id,p_expected_revision:draft.revision,p_status:draft.status,p_priority:draft.priority,
      p_resolution_note:note.trim(),p_action_ref:ref.trim(),p_assigned_to:assigned,p_related_to:related};
  }

  // Raw database rows remain supported; the inbox explicitly supplies normalized
  // rows. Never parse their plain message again, which would erase diagnostics.
  function redactFeedbackForExport(rows, options = {}) {
    if (!Array.isArray(rows)) throw new TypeError('Expected an array of feedback rows.');
    const seen = new Set();
    const out = [];
    const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:?\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
    for (const raw of rows) {
      const n = options.normalized === true ? raw : normalizeFeedbackRow(raw);
      if (!n || typeof n.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(n.id) || seen.has(n.id)) continue;
      seen.add(n.id);
      const context = buildFeedbackEnvelope({category:'bug',message:'metadata',consent:true,includeContext:true,context:n.consent === true ? n.context : null}).context;
      const page = typeof n.page === 'string' ? n.page.replace(/^\/|\/$/g, '') : '';
      const reference = typeof n.actionRef === 'string' && /^(?:LYN-\d{1,9}|PR #\d{1,9})$/.test(n.actionRef) ? n.actionRef : null;
      out.push({
        id: n.id,
        category: CATEGORIES.includes(n.category) ? n.category : 'legacy',
        status: STATUSES.includes(n.status) ? n.status : 'new',
        priority: PRIORITIES.includes(n.priority) ? n.priority : 'normal',
        structured: n.structured === true,
        rating: n.category === 'rating' && [1,2,3,4,5].includes(n.rating) ? n.rating : null,
        stage: context.stage || (ALLOWED_STAGES.includes(page) ? page : 'unknown'),
        platform: context.platform || 'unknown',
        appVersion: context.appVersion || null,
        build: context.build || null,
        generationId: context.generationId || null,
        modelVersion: context.modelVersion || null,
        actionRef: reference,
        resolvedAt: timestamp(n.resolvedAt),
        createdAt: timestamp(n.createdAt),
        updatedAt: timestamp(n.updatedAt),
        // Free text, URL-bearing page, resolution notes and query are omitted.
        // Even a name without punctuation defeats pattern-based PII masking.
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
    normalizeAssignees,
    triageUpdate,
  });
});
