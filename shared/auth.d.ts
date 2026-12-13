export const providers: Readonly<{google:boolean;apple:boolean}>;
export const passwordMinLength:number;
export const nativeGoogleRedirect:string;
export const webRecoveryRedirect:string;
export const resetSentMessage:string;
export function emailValid(value:string):boolean;
export function resetError(status:number,message:string):string;
export function oauthError(code:string,message:string):{kind:'cancel'|'unavailable'|'unknown';message:string};
export function requestPasswordReset(options:{origin:string;key:string;email:string;redirectTo:string;request:typeof fetch}):Promise<string>;
