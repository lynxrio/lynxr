import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from './contracts';

/** Pin the verified account token across the destructive request; never inherit a switched account. */
export async function deleteCloudAccount(client:SupabaseClient<Database>, owner:string) {
  const first=await client.auth.getSession();
  const session=first.data.session;
  if(first.error||!session||session.user.id!==owner||session.user.is_anonymous)throw Error('Your account changed. Sign in again.');
  const verified=await client.auth.getUser(session.access_token);
  if(verified.error||verified.data.user?.id!==owner)throw Error('Verify your account before deleting it.');
  const result=await client.rpc('delete_own_account').setHeader('Authorization',`Bearer ${session.access_token}`);
  if(result.error)throw Error(result.error.message==='active_subscription'?'Cancel your existing subscription and resolve billing before deleting your account. Contact support if needed.':'Account deletion could not be confirmed. Your local recordings have been retained.');
  const current=await client.auth.getSession();
  if(current.data.session&&current.data.session.user.id!==owner)throw Error('The original cloud account was deleted. Your current account was not changed.');
}
