export type DisplayVideo={id:string;url:string|null;caption:string|null;publishedAt:string|null;durationSeconds:number|null;views:number|null;likes:number|null;comments:number|null;shares:number|null};
export type DisplaySnapshot={version:1;provider:'tiktok_display_v2';observedAt:string;account:{followers:number|null;following:number|null;likes:number|null;publicVideos:number|null};videos:DisplayVideo[];coverage:{scope:'authorized_account_public_videos';limit:100;pages:number;hasMore:boolean;fields:string[];statisticsAuthorized:boolean}};
export type AccountEvidence={platform:'tiktok';handle:string;snapshot:DisplaySnapshot};
export function parseEvidence(raw:unknown):AccountEvidence[];
