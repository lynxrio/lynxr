export type Beat = { t?: string; say?: string; do?: string; show?: string };
export type CampaignScriptSource = { version?:number; campaignId?:string; ideaId?:string; sha256?:string; sourceKind?:string; kind?:string };
export type Adaptation = {
  id: string;
  libraryId?: string;
  sourceUrl?: string;
  brandId?: string | null;
  brandName?: string;
  title?: string;
  addedAt?: string;
  status?: string;
  retrying?: boolean;
  retryable?: boolean;
  noteKind?: string;
  note?: string;
  adaptation?: { delivery?: 'spoken' | 'silent'; hook?: string; beats?: Beat[]; cta?: string; caption?: string };
  format?: { name?: string };
  campaignSource?: CampaignScriptSource;
  fromAgency?: { briefId?:string; campaignId?:string; formatId?:string; [key:string]:unknown };
  source?: {
    duration?: number;
    title?: string;
    script?: { text?: string; segments?: [number, number, string][] };
    shots?: { t?: number; visual?: string; onscreen_text?: string }[];
  };
  [key: string]: unknown;
};

export type LibraryItem = {
  id: string; url: string; canon: string; platform: string;
  title?: string; creator?: string; caption?: string; addedAt?: string;
};

export type CreatorData = {
  name?: string;
  creatorProfile?:import('./creator-profile').CreatorProfile;
  adaptations?: Adaptation[];
  library?: LibraryItem[];
  [key: string]: unknown;
};

export type CreatorRow = { id: string; updated_at: string; data: CreatorData };

export const flags: Readonly<Record<'BILLING_LIVE' | 'PORTAL_LIVE' | 'ONBOARD_LIVE' | 'TRACKING_LIVE' | 'SHOWCASE_APP_LIVE' | 'INSIGHTS_APP_LIVE' | 'COACH_APP_LIVE' | 'HOOK_CHECK_APP_LIVE' | 'ONBOARD_V2_LIVE' | 'LINKWALL_LIVE' | 'TOUR_LIVE' | 'TP_ENABLED', boolean>>;
export type Allowance = { used: number; granted: number; period_days: number; used_24h: number; daily_max: number; plan: string; features: string[]; next_room_at: string | null; /** Why there is no room when it isn't their own use. Older servers don't send it. */ hold?: string | null };
export type Plan = { status: string; plan_code: string | null; has_customer: boolean; features: string[]; plans: Record<string, { label: string; granted: number; period_days: number; daily_max: number; for_sale: boolean; features: string[] }>; current_period_end?: string | null; cancel_at?: string | null };
export type BrandFields = { name?: string; site?: string; description?: string; objective?: string; niche?: string };
export type ScriptEdit = { hook?: string; cta?: string; caption?: string; beats?: { say?: string; do?: string; show?: string }[] };
export type CreatorCommand = { kind: 'profile'; name: string } | { kind: 'brand'; id: string; create?: boolean; fields: BrandFields } | { kind: 'script'; id: string; adaptation: ScriptEdit };
export function normalizeEditText(value: string): string;
export function keepPristine(job: { adaptation: unknown; adaptationOrig?: unknown }): void;
export function parseAllowance(value: unknown): Allowance;
export function parsePlan(value: unknown): Plan;
export function allowanceState(value: Allowance): { remaining: number; blocked: boolean; reason: 'daily' | 'window' | null };
export function mutateCreator<T extends object>(data: T, command: CreatorCommand, now: string): T;

export function recordingLink(id: unknown, original?: boolean): string | null;
export function recordingScriptId(raw: string): string | null;

export function recordingIntent(raw:string): {id:string;original:boolean}|null;
export function hasOriginalScript(job:Adaptation):boolean;
export function originalScript(job:Adaptation):Adaptation|null;
export function canRecordScript(job:Adaptation|null|undefined):boolean;
export class CreatorRevisionConflict extends Error {}
export function mergeCreatorRevision<T extends object>(base:T, local:T, remote:T):T;
export function generationVideoUrl(raw:string):string;
export function attributionCode(brandName:string,random?:()=>number):string;
export type GenerationRequest = {id:string;url:string;brandId:string|null;consent:true;libraryId?:string;title?:string};
export function queueCreatorGeneration<T extends object>(document:T,request:GenerationRequest,now:string):{data:T;id:string;created:boolean};

export const generationConsentText:string;
export function generationLinkShape(raw:string):string;

export function localTestHost(host:string):boolean;
export function writerReleaseAvailable(url:string,localTest:boolean,reviewedRelease:boolean):boolean;

export type SocialCapability={readonly enabled:false;readonly label:string;readonly reason:string};
export const socialCapabilities:Readonly<Record<'tiktokInbox'|'tiktokDirect'|'instagramPublish',SocialCapability>>;
export function socialAvailability(destination:string):SocialCapability[];

export type FeedbackInput = {consent:boolean; category:'rating'|'correction'|'bug'|'request'|'general'|'billing'|'account'; message:string; rating?:number; includeContext?:boolean; context?:{stage?:string;platform?:string;appVersion?:string;build?:string;generationId?:string;modelVersion?:string}};
export function feedbackEnvelope(input:FeedbackInput): {version:1;category:FeedbackInput['category'];message:string;consent:true;rating?:number;context?:Record<string,string>};
