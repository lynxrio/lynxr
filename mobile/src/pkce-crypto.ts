type Digest=(algorithm:string,data:BufferSource)=>Promise<ArrayBuffer>;
type CryptoSurface={getRandomValues?:unknown;randomUUID?:unknown;subtle?:{digest?:Digest}};
/** Provide the SDK's PKCE primitives using native crypto, preserving available WebCrypto. */
export function ensurePKCECrypto(runtime:{crypto?:CryptoSurface},native:{getRandomValues:unknown;randomUUID:unknown;digest:Digest}) {
 if(!runtime.crypto)Object.defineProperty(runtime,'crypto',{value:{},configurable:true});
 const crypto=runtime.crypto!;
 if(!crypto.getRandomValues)Object.defineProperty(crypto,'getRandomValues',{value:native.getRandomValues,configurable:true});
 if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:native.randomUUID,configurable:true});
 if(!crypto.subtle?.digest)Object.defineProperty(crypto,'subtle',{value:{...crypto.subtle,digest:native.digest},configurable:true});
}
