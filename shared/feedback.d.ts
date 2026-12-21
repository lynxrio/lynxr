export type FeedbackCategory = 'bug' | 'correction' | 'rating' | 'request' | 'general' | 'billing' | 'account';
export type FeedbackStatus = 'new' | 'triaged' | 'in_progress' | 'resolved' | 'wont_fix';
export type FeedbackPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface FeedbackContext {
  stage?: string;
  platform?: 'ios' | 'web';
  appVersion?: string;
  build?: string;
  generationId?: string;
  modelVersion?: string;
}

export interface FeedbackEnvelopeInput {
  category: FeedbackCategory;
  message: string;
  rating?: number;
  consent: true;
  includeContext?: boolean;
  context?: FeedbackContext;
}

export function buildFeedbackEnvelope(input: FeedbackEnvelopeInput): {
  version: 1;
  category: FeedbackCategory;
  message: string;
  consent: true;
  rating?: number;
  context?: FeedbackContext;
};
export function parseFeedbackMessage(rawMessage: unknown, rowKind?: unknown, rowCategory?: unknown): {
  structured: boolean;
  category: FeedbackCategory | 'legacy';
  message: string;
  rating: number | null;
  context: FeedbackContext | null;
  consent: boolean | null;
};
export function normalizeFeedbackRow(row: unknown): {
  id: string;
  hasCreator: boolean;
  email: string;
  kind: string;
  category: FeedbackCategory | 'legacy';
  status: FeedbackStatus;
  priority: FeedbackPriority;
  message: string;
  rating: number | null;
  context: FeedbackContext | null;
  structured: boolean;
  consent: boolean | null;
  page: string;
  resolutionNote: string;
  actionRef: string;
  resolvedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  revision: number | null;
  assignedTo: string | null;
  relatedTo: string | null;
};
export function redactFeedbackForExport(rows: unknown[], options?: {normalized?: boolean}): Array<Record<string, unknown>>;
export function normalizeAssignees(input: unknown): Array<{id:string;label:string}>;
export function triageUpdate(row: unknown,draft: unknown): Record<string,unknown>;
