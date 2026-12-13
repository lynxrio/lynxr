import type { CreatorData } from './product';
export type FieldKey='brand'|'product'|'compensation'|'deliverables'|'deadline'|'mandatory'|'prohibited'|'rights'|'approval';
export const fields:Readonly<Record<FieldKey,string>>;
export const kinds:Readonly<Record<string,string>>;
export type SourceKind='manual_email'|'forwarded_brief'|'uploaded_text'|'gmail_mock';
export type Span={quote:string;start:number;end:number};
export type Candidate=Span&{value:string;uncertainty:string};
export type Classification={kind:string;label:string;evidence:Span[];uncertainty:string};
export type Source={kind:SourceKind;name:string;sha256:string;length:number};
export type Analysis={version:1;source:Source;text:string;candidates:Record<FieldKey,Candidate[]>;classifications:Classification[];missing:FieldKey[];ambiguous:FieldKey[];warnings:string[]};
export type Campaign={version:1;id:string;ownerId:string;brandId:string;state:'creator_confirmed_brief';source:Source;fields:Record<FieldKey,{value:string;origin:'source_quote'|'creator_edit';evidence:Candidate[];reviewed:true}>;classifications:Classification[];missing:FieldKey[];ambiguous:FieldKey[];warnings:string[];confirmedAt:string;[key:string]:unknown};
export type Evidence={id:string;kind:'historical'|'live';evidenceType:'measured'|'authored'|'inferred'|'simulated';url:string;provenance:string;permittedUse:true;tags:string[];publishedAt?:string};
export type EligibleEvidence=Evidence&{ageHours:number|null;window:string};
export type Concept={id:string;title:string;direction:string;rank:number;rankBasis:string;kind:'authored_concept';mandatory:string;prohibited:string;missing:FieldKey[];evidence:EligibleEvidence[];evidenceStatus:string;disclosure:string};
export type Digest=(text:string)=>Promise<string>;
export function analyzeBrief(input:{kind:SourceKind;name?:string;text:string},sha256:Digest):Promise<Analysis>;
export function initialValues(analysis:Analysis):Record<FieldKey,string>;
export function confirmCampaign(analysis:Analysis,review:{id:string;ownerId:string;brandId:string;values:Record<FieldKey,string>;reviewed:true;storageConsent:true},now:string,sha256:Digest):Promise<Campaign>;
export function validateCampaign(campaign:unknown,owner:string):Campaign;
export function saveCampaign<T extends object>(document:T,campaign:Campaign,owner:string):T;
export function eligibleEvidence(records:Evidence[],now:string):EligibleEvidence[];
export function concepts(campaign:Campaign,owner:string,records:Evidence[],now:string):Concept[];
export function createCampaignScript<T extends CreatorData>(document:T,campaignId:string,ideaId:string,owner:string,now:string):{data:T;id:string;created:boolean};

export function reviewMatches(expected:Campaign,actual:unknown):boolean;

export function templateContext(job:unknown):null|{rows:{key:FieldKey;label:string;value:string;origin:string}[];campaignId:string|null;ideaId:string|null;sourceSha256:string;notice:string};
