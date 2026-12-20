type ImportSteps<T>={saveDraft:()=>Promise<unknown>;importMedia:(uri:string)=>Promise<T>;removeTemporary:(uri:string)=>Promise<void>};
/** Import only a newly selected picker cache copy; never remove its external original. */
async function importPickedMedia<T>(uri:string,cacheRoot:string,steps:ImportSteps<T>,kind:'audio'|'video'):Promise<{value:T;cleanupWarning:string|null}> {
  const source=new URL(uri),prefix=new URL(cacheRoot.replace(/\/$/,'')+'/DocumentPicker/');
  if(source.protocol!=='file:'||source.hostname||source.search||source.hash||/%(?:2f|5c|00)/i.test(source.pathname)||!source.href.startsWith(prefix.href)||source.href===prefix.href)
    throw Error(`The picker did not create a private temporary copy. The original ${kind} was retained.`);
  let value:T;
  try {await steps.saveDraft();value=await steps.importMedia(source.href);}
  catch(error){
    try{await steps.removeTemporary(source.href);}catch{throw Error(`Import did not finish and its temporary copy could not be removed. Your original ${kind}, project and editing draft are retained.`);}
    throw error;
  }
  try{await steps.removeTemporary(source.href);return {value,cleanupWarning:null};}
  catch{return {value,cleanupWarning:`${kind==='audio'?'Audio':'Video'} imported. Its temporary picker copy could not be removed; your original and private project copy are retained.`};}
}
export function importPickedVideo<T>(uri:string,cacheRoot:string,steps:ImportSteps<T>){return importPickedMedia(uri,cacheRoot,steps,'video');}
export function importPickedAudio<T>(uri:string,cacheRoot:string,steps:ImportSteps<T>){return importPickedMedia(uri,cacheRoot,steps,'audio');}
