// Server-only compatibility for existing Edge secret names. No logging, storage
// or mixing canonical/alias pairs. Only the public client key may enter the
// official authorization URL; the client secret never enters a creator response.
import {TikTokFailure} from './tiktok-display.ts';
type Getter = (name: string) => string | undefined;
export function tiktokCredentials(get: Getter): {clientKey:string; clientSecret:string} {
  const value = (name: string) => (get(name) ?? '').trim();
  const key = value('TT_CLIENT_KEY'), secret = value('TT_CLIENT_SECRET');
  let clientKey: string, clientSecret: string;
  if (key || secret) {
    if (!key || !secret) throw new TikTokFailure('configuration');
    clientKey=key; clientSecret=secret;
  } else {
    const keys = [...new Set(['TIKTOK_CLIENT_KEY','tiktok_client_key'].map(value).filter(Boolean))];
    const secrets = [...new Set(['TIKTOK_CLIENT_SECRET','tiktok_client_secret'].map(value).filter(Boolean))];
    if (keys.length!==1 || secrets.length!==1) throw new TikTokFailure('configuration');
    clientKey=keys[0]; clientSecret=secrets[0];
  }
  if (clientKey.length>256 || clientSecret.length>1024 || /[\x00-\x1f\x7f]/.test(clientKey+clientSecret)) throw new TikTokFailure('configuration');
  return {clientKey,clientSecret};
}
