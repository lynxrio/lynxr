/** Import only a newly selected picker cache copy; never remove its external original. */
export async function importPickedVideo<T>(uri:string,cacheRoot:string,steps:{
  saveDraft:()=>Promise<unknown>;importMedia:(uri:string)=>Promise<T>;removeTemporary:(uri:string)=>Promise<void>;
}):Promise<{value:T;cleanupWarning:string|null}> {
  const source=new URL(uri),prefix=new URL(cacheRoot.replace(/\/$/,'')+'/DocumentPicker/');
  if(source.protocol!=='file:'||source.hostname||source.search||source.hash||!source.href.startsWith(prefix.href)||source.href===prefix.href)
    throw Error('The picker did not create a private temporary copy. The original video was retained.');
  let value:T;
  try {await steps.saveDraft();value=await steps.importMedia(source.href);}
  catch(error){
    try{await steps.removeTemporary(source.href);}catch{throw Error('Import did not finish and its temporary copy could not be removed. Your original video, project and editing draft are retained.');}
    throw error;
  }
  try{await steps.removeTemporary(source.href);return {value,cleanupWarning:null};}
  catch{return {value,cleanupWarning:'Video imported. Its temporary picker copy could not be removed; your original and private project copy are retained.'};}
}
