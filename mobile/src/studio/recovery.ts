import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../contracts';

/** A fresh server-verified identity is required; cached session email is insufficient. */
export async function recoverPreviousWorkspace(client: SupabaseClient<Database>, expectedOwner: string,
  previousOwner: string, intendedEmail: string, copy: (owner: string, previous: string) => Promise<number>) {
  if (!intendedEmail || !previousOwner || expectedOwner === previousOwner) throw Error('Local recovery is not configured for this account.');
  async function verify() {
    const {data,error}=await client.auth.getUser();
    if(error || !data.user || data.user.is_anonymous || data.user.id!==expectedOwner ||
      data.user.email?.toLowerCase()!==intendedEmail.toLowerCase() || !data.user.email_confirmed_at)
      throw Error('Sign in with the verified account intended for these local recordings. No original files were changed.');
  }
  await verify();
  const count=await copy(expectedOwner,previousOwner);
  await verify();
  return count;
}
