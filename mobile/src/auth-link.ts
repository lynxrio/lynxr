import {recordingIntent} from '../../shared/product';
import {nativeGoogleRedirect} from '../../shared/auth';
let pending:string|null=null,wanted:string|null=null;
/** The script a link from the website asked for. Signing in first must not lose it. */
export function gotWanted(){const value=wanted;wanted=null;return value;}
export function routeAuthLink(path:string) {
 const script=recordingIntent(path);
 if(script)return wanted='/scripts/'+encodeURIComponent(script.id)+(script.original?'?original=1':'');
 try {const value=new URL(path),expected=new URL(nativeGoogleRedirect);
  if(value.protocol==='lynxr-mobile:'&&value.hostname==='inbox'&&!value.username&&!value.password&&!value.port&&(!value.pathname||value.pathname==='/'))return '/inbox';
  if(value.protocol===expected.protocol&&value.hostname===expected.hostname&&value.pathname===expected.pathname){pending=path;return '/auth/callback';}
 }catch{}
 return path;
}
export function takeAuthLink(){const value=pending;pending=null;return value;}
