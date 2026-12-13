import {nativeGoogleRedirect} from '../../shared/auth';
let pending:string|null=null;
export function routeAuthLink(path:string) {
 try {const value=new URL(path),expected=new URL(nativeGoogleRedirect);
  if(value.protocol===expected.protocol&&value.hostname===expected.hostname&&value.pathname===expected.pathname){pending=path;return '/auth/callback';}
 }catch{}
 return path;
}
export function takeAuthLink(){const value=pending;pending=null;return value;}
