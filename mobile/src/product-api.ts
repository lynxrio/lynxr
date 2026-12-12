import type { SupabaseClient } from '@supabase/supabase-js';
import { mutateCreator, parseAllowance, parsePlan } from '../../shared/product';
import type { CreatorCommand } from '../../shared/product';
import type { CreatorRow, Database } from './contracts';

export class ProductConflict extends Error {}
export function productApi(client: SupabaseClient<Database>, userId: string) {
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
    await owner();
    // A single timestamp-conditional UPDATE prevents a concurrent web/worker edit
    // being overwritten. An absent row uses INSERT, never conflict-merge/upsert.
    const result = row
      ? await client.from('lynxr_creators').update({data}).eq('id',userId).eq('updated_at',expected!).select('id,data,updated_at').maybeSingle()
      : await client.from('lynxr_creators').insert({id:userId,data}).select('id,data,updated_at').single();
    await owner();
    if (result.error?.code === '23505' || !result.error && !result.data)
      throw new ProductConflict('Your cloud workspace changed. Reload before saving. Your draft is still in this form.');
    if (result.error || result.data?.id !== userId)
      throw new Error('Couldn’t confirm this save. Refresh your cloud workspace before retrying; your draft remains in this form.');
    return result.data;
  }
  async function entitlements() {
    await owner();
    const [a,p] = await Promise.all([client.rpc('my_allowance'),client.rpc('my_plan')]);
    await owner();
    if (a.error || p.error) throw new Error('Plan information is unavailable. Your saved scripts and local recordings remain available.');
    return { allowance:parseAllowance(a.data), plan:parsePlan(p.data) };
  }
  return {read,update,entitlements};
}
