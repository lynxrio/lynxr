/** The picture a video has where it was posted, looked up by this phone from the link they put in. Nothing about them is sent along. */
const instagram=/^https:\/\/www\.instagram\.com\/(?:reel|p|tv)\/([\w-]+)/,cdn=/^https:\/\/[\w.-]+\.(?:tiktokcdn(?:-[a-z]+)?|ttwstatic|ibyteimg)\.com\//;
/** Instagram answers this with the picture itself. */
export const instagramPicture=(url:string)=>{const code=instagram.exec(url)?.[1];return code?`https://www.instagram.com/p/${code}/media/?size=l`:null;};
/** TikTok names the picture in the page of the video. Null when it has none, such as a private or deleted one, or when the page has changed. */
export function tiktokPicture(page:string):string|null{
 const text=/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(page)?.[1];if(!text)return null;
 try{
  const scope=JSON.parse(text)?.__DEFAULT_SCOPE__??{},video=(scope['webapp.video-detail']??scope['webapp.reflow.video.detail'])?.itemInfo?.itemStruct?.video;
  return [video?.cover,video?.originCover].find((v):v is string=>typeof v==='string'&&cdn.test(v))??null;
 }catch{return null;}
}
/** Kept while the app is open, so a video is looked up once. One that could not be looked up is tried again the next time it is shown. */
export function pictures(get:(url:string,init:RequestInit)=>Promise<Response>,wait=12000){
 const known=new Map<string,string>(),asking=new Map<string,Promise<string|null>>();
 async function ask(url:string){
  const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),wait);
  try{const page=await get(url,{signal:stop.signal,credentials:'omit'});if(!page.ok)return null;const found=tiktokPicture(await page.text());if(found)known.set(url,found);return found;}
  catch{return null;}finally{clearTimeout(timer);asking.delete(url);}
 }
 return {
  now:(url:string)=>instagramPicture(url)??known.get(url)??null,
  find(url:string):Promise<string|null>{
   const has=instagramPicture(url)??known.get(url);if(has)return Promise.resolve(has);
   if(!/^https:\/\/(?:www|m|vm|vt)\.tiktok\.com\//.test(url))return Promise.resolve(null);
   const now=asking.get(url)??ask(url);asking.set(url,now);return now;
  },
  /** Its address runs out after a day or so. */
  forget:(url:string)=>{known.delete(url);},
 };
}
