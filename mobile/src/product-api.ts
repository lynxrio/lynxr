import type { SupabaseClient } from '@supabase/supabase-js';
import { mutateCreator, parseAllowance, parsePlan, queueCreatorGeneration } from '../../shared/product';
import type { BrandFields, CreatorCommand } from '../../shared/product';
import type { CreatorRow, Database } from './contracts';
import type { Submission } from './jobs';
import {saveCampaign,createCampaignScript} from '../../shared/campaign';
import type {Campaign} from '../../shared/campaign';
import {saveProfile,type ProfilePatch} from '../../shared/creator-profile';
import {addSource,setSourceState,type SourceAction} from '../../shared/creator-sources';

export class ProductConflict extends Error {}
export function productApi(client: SupabaseClient<Database>, userId: string,options:{campaignWrites?:boolean}={}) {
  async function owner() {
    const { data, error } = await client.auth.getSession();
    if (error || !data.session || data.session.user.is_anonymous || data.session.user.id !== userId)
      throw new Error('Your account changed. Sign in again.');
  }
  async function read(): Promise<CreatorRow | null> {
    await owner();
    const { data, error } = await client.from('lynxr_creators').select('id,data,updated_at').eq('id',userId).maybeSingle();
    await owner();
    if (error || data && (data.id !== userId || !data.updated_at || !data.data || typeof data.data !== 'object'))
      throw new Error('Couldn’t load your cloud workspace. Check your connection and try again.');
    return data;
  }
  async function update(command: CreatorCommand, expected: string | null) {
    const row = await read();
    if ((row?.updated_at ?? null) !== expected)
      throw new ProductConflict('Your cloud workspace changed. Reload the latest version and review your edits before saving. Your draft is still in this form.');
    const data = mutateCreator(row?.data ?? {}, command, new Date().toISOString());
    return persist(row,data);
  }
  async function persist(row:CreatorRow|null,data:CreatorRow['data']) {
    await owner();
    // A single timestamp-conditional UPDATE prevents a concurrent web/worker edit
    // being overwritten. An absent row uses INSERT, never conflict-merge/upsert.
    const result = row
      ? await client.from('lynxr_creators').update({data}).eq('id',userId).eq('updated_at',row.updated_at).select('id,data,updated_at').maybeSingle()
      : await client.from('lynxr_creators').insert({id:userId,data}).select('id,data,updated_at').single();
    await owner();
    if (result.error?.code === '23505' || !result.error && !result.data)
      throw new ProductConflict('Your cloud workspace changed. Reload before saving. Your draft is still in this form.');
    if (result.error || result.data?.id !== userId)
      throw new Error('Couldn’t confirm this save. Refresh your cloud workspace before retrying; your draft remains in this form.');
    return result.data;
  }
  async function submit(submission:Submission) {
    if(submission.userId!==userId) throw new Error('This request belongs to another account.');
    if(submission.contract!=='creator-v1') throw new Error('This saved request uses the older generation service. It has been retained. Check its status before starting a new request.');
    for(let attempt=0;attempt<4;attempt++) {
      const row=await read();
      const next=queueCreatorGeneration(row?.data??{}, {id:submission.id,url:submission.url,brandId:submission.brand||null,consent:submission.consent},new Date().toISOString());
      if(!next.created) return next.id;
      try {await persist(row,next.data);return next.id;}
      catch(error) {if(!(error instanceof ProductConflict))throw error;}
    }
    throw new ProductConflict('Your workspace is busy. Your saved request is retained; retry to confirm its status.');
  }
  async function campaignRow(expected:string|null) {
    if(options.campaignWrites!==true)throw Error('Campaign cloud saves await the reviewed writer release. Your form is retained.');
    const row=await read();
    if((row?.updated_at??null)!==expected)throw new ProductConflict('Your workspace changed. Your brief is retained; reload and review before saving.');
    return row;
  }
  async function campaignSave(campaign:Campaign,expected:string|null) {
    const row=await campaignRow(expected);
    return persist(row,saveCampaign(row?.data??{},campaign,userId));
  }
  async function campaignScript(campaignId:string,ideaId:string,expected:string|null) {
    const row=await campaignRow(expected);
    const result=createCampaignScript(row?.data??{},campaignId,ideaId,userId,new Date().toISOString());
    return {row:result.created?await persist(row,result.data):row!,id:result.id};
  }
  async function sourceSave(input:{id:string;url:string}) {
    for(let attempt=0;attempt<4;attempt++){
      const row=await read(),next=addSource(row?.data??{},input,new Date().toISOString());
      if(!next.created)return next.id;
      try{await persist(row,next.data);return next.id;}catch(e){if(!(e instanceof ProductConflict))throw e;}
    }
    throw new ProductConflict('Your workspace is busy. The shared link is retained; retry to confirm its status.');
  }
  async function sourceAction(id:string,state:SourceAction,expected:string|null){
    const row=await read();
    if((row?.updated_at??null)!==expected)throw new ProductConflict('Your library changed. Refresh and review this source before saving.');
    return persist(row,setSourceState(row?.data??{},id,state,new Date().toISOString()));
  }
  async function profileSave(patch:ProfilePatch,expected:string|null,brand?:{id:string;fields:BrandFields;create:boolean}) {
    const row=await read();
    if((row?.updated_at??null)!==expected)throw new ProductConflict('Your profile changed on another device. Your draft is retained; reload and review before saving.');
    const now=new Date().toISOString();
    const data=brand?mutateCreator(row?.data??{},{kind:'brand',...brand},now):row?.data??{};
    return persist(row,saveProfile(data,patch,now));
  }
  async function entitlements() {
    await owner();
    const [a,p] = await Promise.all([client.rpc('my_allowance'),client.rpc('my_plan')]);
    await owner();
    if (a.error || p.error) throw new Error('Plan information is unavailable. Your saved scripts and local recordings remain available.');
    return { allowance:parseAllowance(a.data), plan:parsePlan(p.data) };
  }
  return {read,update,submit,entitlements,campaignSave,campaignScript,profileSave,sourceSave,sourceAction};
}
