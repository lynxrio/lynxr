import {recordingIntent} from '../../shared/product';
import {nativeGoogleRedirect} from '../../shared/auth';
let pending:string|null=null;
export function routeAuthLink(path:string) {
 const script=recordingIntent(path);
 if(script)return '/scripts/'+encodeURIComponent(script.id)+(script.original?'?original=1':'');
 try {const value=new URL(path),expected=new URL(nativeGoogleRedirect);
  if(value.protocol==='lynxr-mobile:'&&value.hostname==='inbox'&&!value.username&&!value.password&&!value.port&&(!value.pathname||value.pathname==='/'))return '/inbox';
  if(value.protocol===expected.protocol&&value.hostname===expected.hostname&&value.pathname===expected.pathname){pending=path;return '/auth/callback';}
 }catch{}
 return path;
}
export function takeAuthLink(){const value=pending;pending=null;return value;}
