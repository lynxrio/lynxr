import type {DurableStorage} from './jobs';
export function creationDraft(storage:DurableStorage,owner:string){
 const key='lynxr.creation-draft.v1:'+owner;
 const valid=(v:unknown):v is {version:1;owner:string;url:string;brand:string}=>{const x=v as {version?:number;owner?:string;url?:unknown;brand?:unknown};return !!x&&x.version===1&&x.owner===owner&&typeof x.url==='string'&&x.url.length<=2048&&typeof x.brand==='string'&&x.brand.length<=100;};
 return {async load(){const raw=await storage.getItem(key);if(!raw)return null;let v:unknown;try{v=JSON.parse(raw);}catch{throw Error('Your inspiration draft needs recovery. It has been retained.');}if(!valid(v))throw Error('Your inspiration draft is incompatible. It has been retained.');return {url:v.url,brand:v.brand};},async save(url:string,brand:string){const v={version:1 as const,owner,url,brand};if(!valid(v))throw Error('Shorten the inspiration link or brand identifier before saving.');await storage.setItem(key,JSON.stringify(v));},clear:()=>storage.removeItem(key)};
}
