/**
 * The meme and page clips are not in the repo until their rights are cleared, so an app built without them has none.
 * Asked for by name: the clip if it is here, or null, and lynxr simply stays himself.
 */
const here=(require as unknown as {context(dir:string,deep:boolean,match:RegExp):{(file:string):number;keys():string[]}}).context('../assets/reactions',false,/^\.\/(meme|page)-[a-z-]+\.gif$/);
const files=new Set(here.keys());
export const clip=(name:string):number|null=>files.has(`./${name}.gif`)?here(`./${name}.gif`):null;
/** Only the ones that are here. */
export const clips=(list:readonly (readonly [name:string,ms:number])[])=>list.flatMap(([name,ms])=>{const source=clip(name);return source===null?[]:[{name,source,ms}];});
