import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from './contracts';
import {localTestHost} from './environment';
import {parseEvidence} from '../../shared/social-evidence';
export type SocialPlatform='instagram'|'tiktok';
export type ConnectedAccount={platform:SocialPlatform;handle:string;since:string;status:'active'|'needs_reconnect';provider_api?:'tiktok_display_v2'|'instagram_graph_v25'|null};
export type SocialProfile={platform:SocialPlatform;handle:string;verified_at:string|null;verify_code:string;status:string};
export type Connections={platforms:Record<SocialPlatform,boolean>;connected:ConnectedAccount[];profiles:SocialProfile[]};
export type ObservedPost={id:number;platform:SocialPlatform;handle:string|null;url:string;caption:string|null;posted_at:string|null;views:number|null;likes:number|null;comments:number|null;metrics_at:string|null;origin:'tracked'|'pasted';adaptation_id:string|null};
const platform=(v:unknown):v is SocialPlatform=>v==='instagram'||v==='tiktok';
const handle=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9._]{1,30}$/.test(v);
const timestamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function parseConnections(raw:unknown,profiles:unknown):Connections{
 const v=raw as Connections;
 if(!v||typeof v.platforms?.instagram!=='boolean'||typeof v.platforms?.tiktok!=='boolean'||!Array.isArray(v.connected)||!Array.isArray(profiles))throw Error('Account connections are unavailable. Refresh or try again later.');
 const connected=v.connected.map(c=>{
  if(!platform(c.platform)||!handle(c.handle)||!timestamp(c.since)||!['active','needs_reconnect'].includes(c.status)||c.provider_api!==undefined&&c.provider_api!==null&&c.provider_api!=='tiktok_display_v2'&&c.provider_api!=='instagram_graph_v25')throw Error('Account status is incompatible. Refresh or update Lynxr.');
  return {platform:c.platform,handle:c.handle,since:c.since,status:c.status,...(c.provider_api!==undefined?{provider_api:c.provider_api}:{})};
 });
 const items=profiles.map((p:SocialProfile)=>{
  if(!p||!platform(p.platform)||!handle(p.handle)||!(p.verified_at===null||timestamp(p.verified_at))||typeof p.verify_code!=='string'||p.verify_code.length>80||typeof p.status!=='string'||p.status.length>80)throw Error('Profile status is incompatible. Refresh or update Lynxr.');
  return {platform:p.platform,handle:p.handle,verified_at:p.verified_at,verify_code:p.verify_code,status:p.status};
 });
 return {platforms:{instagram:v.platforms.instagram,tiktok:v.platforms.tiktok},connected,profiles:items};
}
export function officialAuthorizationUrl(value:unknown,p:SocialPlatform){
 if(typeof value!=='string')throw Error('The connection service returned an invalid authorization link.');
 const u=new URL(value),host=p==='instagram'?'www.instagram.com':'www.tiktok.com',path=p==='instagram'?'/oauth/authorize':'/v2/auth/authorize/';
 if(u.protocol!=='https:'||u.hostname!==host||u.port||u.username||u.password||u.hash||u.pathname!==path||!u.searchParams.get('state')||u.searchParams.get('response_type')!=='code')throw Error('The connection service returned an invalid authorization link.');
 return u.href;
}
export function parsePosts(value:unknown):ObservedPost[]{
 if(!Array.isArray(value)||value.length>200)throw Error('Video observations are unavailable.');
 return value.map(p=>{
  if(!p||!Number.isSafeInteger(p.id)||!platform(p.platform)||!(p.handle===null||handle(p.handle))||!['tracked','pasted'].includes(p.origin)||typeof p.url!=='string'||!(p.caption===null||typeof p.caption==='string'&&p.caption.length<=1000)||!(p.adaptation_id===null||typeof p.adaptation_id==='string')||['posted_at','metrics_at'].some(k=>p[k]!==null&&!timestamp(p[k]))||['views','likes','comments'].some(k=>p[k]!==null&&(!Number.isSafeInteger(p[k])||p[k]<0)))throw Error('Video observations are incompatible.');
  const u=new URL(p.url);if(u.protocol!=='https:'||u.username||u.password||u.port||!['instagram.com','www.instagram.com','tiktok.com','www.tiktok.com','vm.tiktok.com','vt.tiktok.com'].includes(u.hostname))throw Error('The video source is not supported.');
  return {id:p.id,platform:p.platform,handle:p.handle,url:u.href,caption:p.caption,posted_at:p.posted_at,views:p.views,likes:p.likes,comments:p.comments,metrics_at:p.metrics_at,origin:p.origin,adaptation_id:p.adaptation_id};
 });
}
export function socialApi(client:SupabaseClient<Database>,owner:string,origin:string,publishableKey:string,request:typeof fetch=fetch){
 const base=new URL(origin);if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&localTestHost(base.hostname)))throw Error('Invalid backend configuration.');
 async function session(){const s=await client.auth.getSession();if(s.error||!s.data.session||s.data.session.user.is_anonymous||s.data.session.user.id!==owner)throw Error('Your account changed. Sign in again.');return s.data.session;}
 async function send(path:string,body?:object){
  if(process.env.EXPO_PUBLIC_APP_STORE_RELEASE==='1')throw Error('Account connections are unavailable in this version.');
  const s=await session();let response:Response;
  try{response=await request(new URL(path,base).href,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${s.access_token}`,apikey:publishableKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error'});}catch{throw Error('Couldn’t reach account services. Check your connection and try again.');}
  await session();const value=await response.json().catch(()=>null);await session();
  if(!response.ok||value===null)throw Error('Account services are unavailable for this action. Try again later.');
  return value;
 }
 const rpc=(name:string,p:SocialPlatform,h:string)=>{if(!platform(p)||!handle(h))throw Error('Enter a valid public username.');return send('/rest/v1/rpc/'+name,{p_platform:p,p_handle:h});};
 return {
  async connections(){const [v,p]=await Promise.all([send('/rest/v1/rpc/my_insights',{}),send('/rest/v1/lynxr_profiles?creator_id=eq.'+encodeURIComponent(owner)+'&select=platform,handle,verified_at,verify_code,status&order=added_at.asc')]);return parseConnections(v,p);},
  async posts(){return parsePosts(await send('/rest/v1/lynxr_posts?creator_id=eq.'+encodeURIComponent(owner)+'&select=id,platform,handle,url,caption,posted_at,views,likes,comments,metrics_at,origin,adaptation_id&order=posted_at.desc.nullslast&limit=200'));},
  async evidence(){return parseEvidence(await send('/rest/v1/rpc/my_connected_account_evidence',{}));},
  async sync(p:SocialPlatform,h:string){if(p!=='tiktok'||!handle(h))throw Error('Choose an authorized TikTok account.');const r=await send('/functions/v1/insights-connect',{action:'sync',platform:p,handle:h});if(r.ok!==true||typeof r.cached!=='boolean')throw Error('Account synchronization could not be confirmed.');return {cached:r.cached as boolean};},
  async add(p:SocialPlatform,h:string,authorized:boolean){if(!authorized)throw Error('Authorize tracking of your own account before adding it.');const r=await rpc('set_my_profile',p,h);if(r.ok!==true)throw Error(r.why==='taken'?'This profile is already verified by another account.':r.why==='too_many_profiles'?'You can add up to four profiles.':'Couldn’t add this profile. Check the username and try again.');},
  async check(p:SocialPlatform,h:string){const r=await rpc('request_profile_check',p,h);if(r.ok!==true)throw Error('Couldn’t request verification. Check the bio code and try later.');},
  async remove(p:SocialPlatform,h:string){if(await rpc('remove_my_profile',p,h)!==true)throw Error('Profile removal could not be confirmed. Refresh before retrying.');},
  async disconnect(p:SocialPlatform,h:string){
   if(p==='tiktok'){
    if(!handle(h))throw Error('Choose your own TikTok account.');
    const r=await send('/functions/v1/insights-connect',{action:'disconnect',platform:p,handle:h});
    if(r.ok!==true||r.localRemoved!==true||!['confirmed','unconfirmed'].includes(r.remoteRevocation))throw Error('Disconnection could not be confirmed. Refresh before retrying.');
    return {remoteRevocation:r.remoteRevocation as 'confirmed'|'unconfirmed'};
   }
   const r=await rpc('disconnect_my_insights',p,h);if(r.ok!==true)throw Error('Disconnection could not be confirmed. Refresh before retrying.');
   return {remoteRevocation:'unconfirmed' as const};
  },
  async start(p:SocialPlatform,h:string){if(!platform(p)||!handle(h))throw Error('Choose your verified account.');const r=await send('/functions/v1/insights-connect',{action:'start',platform:p,handle:h});return officialAuthorizationUrl(r.url,p);},
 };
}
