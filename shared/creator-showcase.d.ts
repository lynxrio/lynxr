export type ShowcaseObservation={ownerId:string;ownership:'authorized_provider';provider:'tiktok_display_v2'|'instagram_graph_v25';platform:'tiktok'|'instagram';url:string;title:string;observedAt:string;publishedAt:string|null;views:number|null;likes:number|null;comments:number|null;shares:number|null};
export type PublicationLink={ownerId:string;verification:'provider_confirmed';url:string;scriptId:string;projectId:string;exportId:string};
export type ShowcaseReference={ownerId:string;url:string;title:string;niches:string[];hook?:string|null;scriptId?:string|null;sourceId?:string};
export type ShowcaseVideo=(ShowcaseObservation|ShowcaseReference)&{key:string;kind:'lynxr'|'personal'|'niche_reference'|'saved_reference';tier:number;views:number|null;likes:number|null;comments:number|null;shares:number|null;publication:PublicationLink|null};
export function showcase(input:{ownerId:string;observations?:ShowcaseObservation[];publications?:PublicationLink[];references?:ShowcaseReference[];niches?:string[];now?:number}):ShowcaseVideo[];
export function videoIdentity(url:string):string|null;
