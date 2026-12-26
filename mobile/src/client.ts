import contracts from '../../shared/contracts.json';
import {feedbackEnvelope} from '../../shared/product';
import {emailValid,passwordMinLength,webRecoveryRedirect} from '../../shared/auth';
import {registrationPolicy} from './registration';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClientOptions } from '@supabase/supabase-js';
import type { Database } from './contracts';

// Prevent accidental queue, profile, storage, RPC or billing writes even if a
// future caller bypasses the read-only database types.
export function readOnlyTransport(origin: string, request: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const allowed = url.origin === new URL(origin).origin && (
      (method === 'GET' && url.pathname === '/rest/v1/lynxr_creators')
      || (method === 'POST' && url.pathname === '/auth/v1/token'
        && ['password', 'refresh_token'].includes(url.searchParams.get('grant_type') ?? ''))
      || (method === 'POST' && url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'local')
    );
    if (!allowed) throw new Error('This companion only supports signing in, signing out, and reading scripts.');
    return request(input, init);
  };
}

export function createLynxrClient(url: string, key: string,
  storage: NonNullable<SupabaseClientOptions<'public'>['auth']>['storage'], request: typeof fetch = fetch, mobile = false) {
  return createClient<Database>(url, key, {
    auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: mobile ? 'pkce' : 'implicit' },
    global: { fetch: mobile ? mobileTransport(url, request) : readOnlyTransport(url, request) },
  });
}

const webRPCs = new Set(Object.entries(contracts.rpc).filter(([,c]) => c.availability === 'required-web').map(([name]) => name));
const mobileRPCs = new Set(['mobile_snapshot', 'mobile_submit_job', 'mobile_retry_job', 'mobile_create_brand', 'mobile_request_deletion', 'mobile_report_script', 'delete_own_account']);
export function mobileTransport(origin: string, request: typeof fetch): typeof fetch {
  return async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const rpc = u.pathname.startsWith('/rest/v1/rpc/') && (mobileRPCs.has(u.pathname.slice('/rest/v1/rpc/'.length)) || webRPCs.has(u.pathname.slice('/rest/v1/rpc/'.length)));
    const token = u.pathname === '/auth/v1/token' && u.searchParams.getAll('grant_type').length === 1 && ['password', 'refresh_token', 'pkce', 'id_token'].includes(u.searchParams.get('grant_type')!);
    const logout = u.pathname === '/auth/v1/logout' && u.searchParams.getAll('scope').length === 1 && u.searchParams.get('scope') === 'local';
    const allowed = u.origin === new URL(origin).origin && !u.username && !u.password && !u.hash && (
      method === 'GET' && (u.pathname === '/rest/v1/lynxr_creators' || ['/auth/v1/user','/auth/v1/settings'].includes(u.pathname) && !u.search) ||
      method === 'POST' && u.pathname === '/auth/v1/recover' && u.searchParams.getAll('redirect_to').length === 1 && u.searchParams.get('redirect_to') === 'https://lynxr.io/' && [...u.searchParams.keys()].every(k=>k==='redirect_to') ||
      feedbackWrite(u, method, init?.body) || cloudWrite(u, method, init?.body) ||
      registrationWrite(u, method, init?.body) || otpVerifyWrite(u, method, init?.body) || phoneCheckWrite(u, method, init?.body) ||
      method === 'POST' && (rpc && !u.search || token && [...u.searchParams.keys()].every(k => k === 'grant_type') || logout && [...u.searchParams.keys()].every(k => k === 'scope')));
    if (!allowed) throw new Error('Request is outside the mobile contract.');
    return request(input, { ...init, redirect: 'error' });
  };
}

/** Match only the existing web email registration contract, never admin Auth. */
function registrationWrite(u:URL,method:string,body:BodyInit|null|undefined){
 if(method!=='POST'||!['/auth/v1/signup','/auth/v1/resend'].includes(u.pathname)||typeof body!=='string'||new TextEncoder().encode(body).length>16000)return false;
 if(u.searchParams.getAll('redirect_to').length!==1||u.searchParams.get('redirect_to')!==webRecoveryRedirect||[...u.searchParams.keys()].some(k=>k!=='redirect_to'))return false;
 try {
  const value=JSON.parse(body);
  if(!value||!emailValid(value.email))return false;
  if(u.pathname==='/auth/v1/resend')return Object.keys(value).sort().join(',')==='email,type'&&value.type==='signup';
  const c=value.data?.consent;
  return Object.keys(value).sort().join(',')==='data,email,password'&&typeof value.password==='string'&&value.password.length>=passwordMinLength&&
   Object.keys(value.data).join(',')==='consent'&&c&&Object.keys(c).sort().join(',')==='at,privacy,terms,via'&&
   c.privacy===registrationPolicy.privacy&&c.terms===registrationPolicy.terms&&c.via==='password'&&typeof c.at==='string'&&Number.isFinite(Date.parse(c.at));
 }catch{return false;}
}

/** Allow 6-digit email OTP verification for signup confirmation only. */
function otpVerifyWrite(u:URL,method:string,body:BodyInit|null|undefined){
 if(method!=='POST'||u.pathname!=='/auth/v1/verify'||u.search||typeof body!=='string'||new TextEncoder().encode(body).length>4000)return false;
 try {
  const value=JSON.parse(body);
  return !!value&&Object.keys(value).sort().join(',')==='email,token,type'&&value.type==='signup'&&emailValid(value.email)&&typeof value.token==='string'&&/^\d{6}$/.test(value.token);
 }catch{return false;}
}

/** Asks whether this account's phone was checked, with nothing or with two of Apple's tokens for the phone. No other function can be called. */
function phoneCheckWrite(u:URL,method:string,body:BodyInit|null|undefined){
 if(method!=='POST'||u.pathname!=='/functions/v1/phone-check'||u.search||typeof body!=='string'||body.length>40000)return false;
 try{
  const value=JSON.parse(body);
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const keys=Object.keys(value);
  const token=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9+/]{18,}={0,2}$/.test(v);
  return !keys.length||keys.sort().join(',')==='token,token2'&&token(value.token)&&token(value.token2)&&value.token!==value.token2;
 }catch{return false;}
}

/** Additional web contract writes are narrowly shaped; server RLS remains the
 * authorization boundary. productApi also fences the verified session owner. */
function cloudWrite(u: URL, method: string, body: BodyInit | null | undefined) {
  if (u.pathname !== '/rest/v1/lynxr_creators' || !['PATCH','POST'].includes(method) || typeof body !== 'string' || new TextEncoder().encode(body).length > 1000000) return false;
  if ([...u.searchParams.keys()].some(k => !['id','updated_at','select'].includes(k))) return false;
  if (u.searchParams.getAll('select').length !== 1 || u.searchParams.get('select') !== 'id,data,updated_at') return false;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  try {
    const value=JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value) || !value.data || typeof value.data !== 'object' || Array.isArray(value.data)) return false;
    if (method === 'POST') return Object.keys(value).sort().join(',') === 'data,id' && typeof value.id === 'string' && uuid.test(value.id) && !u.searchParams.has('id') && !u.searchParams.has('updated_at');
    return Object.keys(value).join(',') === 'data' && u.searchParams.getAll('id').length === 1 && uuid.test((u.searchParams.get('id')??'').replace(/^eq\./,'')) && (u.searchParams.get('id')??'').startsWith('eq.') && u.searchParams.getAll('updated_at').length === 1 && /^eq\.\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(u.searchParams.get('updated_at')??'');
  } catch { return false; }
}

/** Insert only; creator read/update/delete and arbitrary diagnostics stay blocked. */
function feedbackWrite(u: URL, method: string, body: BodyInit | null | undefined) {
  if (u.pathname !== '/rest/v1/lynxr_feedback' || method !== 'POST' || u.search || typeof body !== 'string' || new TextEncoder().encode(body).length > 16000) return false;
  try {
    const row = JSON.parse(body);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!row || Object.keys(row).sort().join(',') !== 'creator_id,email,id,kind,message,page' || !uuid.test(row.id) || !uuid.test(row.creator_id) || row.email !== '' || typeof row.message !== 'string') return false;
    const envelope = JSON.parse(row.message);
    const clean = feedbackEnvelope({...envelope, includeContext:!!envelope.context});
    if (JSON.stringify(clean) !== JSON.stringify(envelope)) return false;
    return row.kind === (clean.category === 'bug' ? 'broken' : 'idea') && row.page === (clean.context?.stage ?? '');
  } catch { return false; }
}
