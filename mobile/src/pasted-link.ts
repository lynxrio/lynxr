/** "tiktok" and who made it, when the link says so. */
export function linkName(url:string){
 const {hostname,pathname}=new URL(url),who=pathname.match(/^\/(@[\w.-]+)\//)?.[1];
 return {from:hostname.includes('tiktok')?'tiktok' as const:'instagram' as const,who:who??null,short:url.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'')};
}
