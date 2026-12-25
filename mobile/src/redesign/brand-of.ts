import type {Adaptation} from '../contracts';
import type {Project} from '../studio/model';
/** What was put with which brand by hand, by the id of the script or the video. Empty for "general". */
export type Filing=Record<string,string>;
/** The heading for what has no brand, called "general". Nothing is ever left out of both. */
export const none='none';
const first=(known:ReadonlySet<string>,...from:(string|null|undefined)[])=>{const id=from.find(v=>v!==null&&v!==undefined);return id&&known.has(id)?id:none;};
/** Where they put it, or else the brand it was written for. */
export const scriptBrand=(job:Pick<Adaptation,'id'|'brandId'>,filing:Filing,known:ReadonlySet<string>)=>first(known,filing[job.id],job.brandId);
/** Where they put it, or else wherever its script is. */
export const videoBrand=(p:Project,filing:Filing,known:ReadonlySet<string>)=>first(known,filing[p.id],filing[p.script?.id?.replace(/^original:/,'')],p.script?.snapshot?.brandId,p.creatorContext?.brand?.id);
export function readFiling(raw:string|null):Filing{
 try{const v=JSON.parse(raw??'{}') as unknown;return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter((e):e is [string,string]=>typeof e[1]==='string')):{};}catch{return {};}
}
