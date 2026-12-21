// Meta privacy callbacks. Fixed, bounded inputs; no raw request/identity logging.
// Crypto uses the platform's established HMAC/SHA-256 implementation only.
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
const digest = async (text: string) => hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length/4)*4, "=")), c => c.charCodeAt(0));
async function hmac(key: Uint8Array, text: string) {
  const imported = await crypto.subtle.importKey("raw", new Uint8Array(key).buffer, {name:"HMAC", hash:"SHA-256"}, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", imported, encoder.encode(text)));
}
export class MetaPrivacyFailure extends Error {
  readonly kind: "invalid" | "configuration";
  constructor(kind: "invalid" | "configuration") { super(kind); this.name = "MetaPrivacyFailure"; this.kind = kind; }
}
export type MetaPrivacyEvent = {appScopedId: string; before: string; subjectHash: string; requestHash: string; confirmationCode: string; codeHash: string};
export async function metaSubjectHash(appId: string, userId: string, key: Uint8Array) {
  if (!/^[0-9]{1,32}$/.test(appId) || !/^[0-9]{1,32}$/.test(userId) || key.length !== 32) throw new MetaPrivacyFailure("configuration");
  return await hmac(key, `lynxr:meta-subject:v1:${appId}:${userId}`);
}
export async function readMetaPrivacyEvent(req: Request, appId: string, secret: string, vaultKey: Uint8Array | null): Promise<MetaPrivacyEvent> {
  if (!/^[0-9]{1,32}$/.test(appId) || !secret || !vaultKey || vaultKey.length !== 32) throw new MetaPrivacyFailure("configuration");
  try {
    if (!req.headers.get("content-type")?.toLowerCase().match(/^application\/x-www-form-urlencoded(?:\s*;|$)/)) throw new Error();
    const reader = req.body?.getReader(); if (!reader) throw new Error();
    let size = 0, timedOut = false; const chunks: Uint8Array[] = [];
    const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 5000);
    try {
      while (true) {
        const chunk = await reader.read(); if (chunk.done) break;
        size += chunk.value.length; if (size > 32768) { await reader.cancel(); throw new Error(); }
        chunks.push(chunk.value);
      }
      if (timedOut) throw new Error();
    } finally { clearTimeout(timer); reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const values = new URLSearchParams(new TextDecoder("utf-8", {fatal:true}).decode(bytes)).getAll("signed_request");
    if (values.length !== 1) throw new Error();
    const signed = values[0], parts = signed.split(".");
    if (signed.length > 16384 || parts.length !== 2 || !/^[A-Za-z0-9_-]{43}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{1,16000}$/.test(parts[1])) throw new Error();
    const verifier = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", verifier, decode(parts[0]), encoder.encode(parts[1]))) throw new Error();
    const payload = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(decode(parts[1])));
    if (!payload || payload.algorithm !== "HMAC-SHA256" || typeof payload.user_id !== "string" || !/^[0-9]{1,32}$/.test(payload.user_id) ||
        !Number.isSafeInteger(payload.issued_at) || payload.issued_at <= 0 || payload.issued_at > Date.now()/1000 + 300) throw new Error();
    const requestHash = await digest(signed);
    const confirmationCode = await hmac(encoder.encode(secret), `lynxr:meta-deletion:v1:${appId}:${requestHash}`);
    return {appScopedId:payload.user_id, before:new Date((payload.issued_at+1)*1000).toISOString(),
      subjectHash:await metaSubjectHash(appId, payload.user_id, vaultKey), requestHash, confirmationCode, codeHash:await digest(confirmationCode)};
  } catch { throw new MetaPrivacyFailure("invalid"); }
}
export async function metaCodeHash(code: string) { return /^[0-9a-f]{64}$/.test(code) ? await digest(code) : null; }
