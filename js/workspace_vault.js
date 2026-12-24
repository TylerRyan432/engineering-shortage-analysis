// Client-side encrypted portable snapshots. Neither key nor passphrase is persisted or sent.
import { parseBundle, MAX_BACKUP_BYTES } from "./workspace_store.js";
export const VAULT_KEY="emi.consultant-workspace.encrypted.v1";
export const VAULT_FORMAT="emi-encrypted-workspace";
export const VAULT_ITERATIONS=600000;
export const MAX_ENVELOPE_BYTES=7_000_000;
const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
const aad=encoder.encode("emi-encrypted-workspace:v1:PBKDF2-SHA256:600000:AES-256-GCM");
const requireCrypto=()=>{if(!globalThis.crypto?.subtle||!globalThis.crypto?.getRandomValues)throw new Error("Encryption requires a secure browser context (HTTPS or localhost).");return globalThis.crypto;};
const b64=bytes=>{let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const unb64=(s,max)=>{
  if(typeof s!=="string"||s.length>Math.ceil(max/3)*4||!s.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||s.length%4)throw new Error("Invalid encrypted snapshot encoding.");
  const a=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(a.length>max||b64(a)!==s)throw new Error("Invalid encrypted snapshot encoding.");return a;
};
function passphraseCheck(pass){
  if(typeof pass!=="string"||pass.length<14||pass.length>512)throw new Error("Use a strong passphrase of at least 14 characters (prefer four or more random words); maximum 512.");
}
async function keyFor(pass,salt){
  const c=requireCrypto(),material=await c.subtle.importKey("raw",encoder.encode(pass),"PBKDF2",false,["deriveKey"]);
  return c.subtle.deriveKey({name:"PBKDF2",salt,iterations:VAULT_ITERATIONS,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export function parseEnvelope(raw){
  if(typeof raw!=="string"||encoder.encode(raw).length>MAX_ENVELOPE_BYTES)throw new Error("Encrypted snapshot is too large or not text.");
  let e;try{e=JSON.parse(raw);}catch{throw new Error("Invalid encrypted snapshot JSON.");}
  if(!e||e.format!==VAULT_FORMAT||e.version!==1||e.kdf!=="PBKDF2-SHA256"||e.iterations!==VAULT_ITERATIONS||e.cipher!=="AES-256-GCM")throw new Error("Unsupported encrypted snapshot format.");
  const salt=unb64(e.salt,16),iv=unb64(e.iv,12),ciphertext=unb64(e.ciphertext,MAX_BACKUP_BYTES+16);
  if(salt.length!==16||iv.length!==12||ciphertext.length<17)throw new Error("Invalid encrypted snapshot size.");
  return {salt,iv,ciphertext};
}
// Applied to new snapshots only, so backups made under the earlier rule still unlock.
function strengthCheck(pass){
  if(new Set(pass).size<6||/^(.{1,6}?)\1+.{0,5}$/.test(pass))throw new Error("That passphrase is too repetitive to be strong. Use four or more unrelated words.");
}
export async function encryptWorkspace(raw,pass){
  passphraseCheck(pass);strengthCheck(pass);parseBundle(raw);
  if(encoder.encode(raw).length>MAX_BACKUP_BYTES)throw new Error("Workspace exceeds the backup limit.");
  const c=requireCrypto(),salt=c.getRandomValues(new Uint8Array(16)),iv=c.getRandomValues(new Uint8Array(12)),key=await keyFor(pass,salt);
  const ciphertext=new Uint8Array(await c.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},key,encoder.encode(raw)));
  return JSON.stringify({format:VAULT_FORMAT,version:1,kdf:"PBKDF2-SHA256",iterations:VAULT_ITERATIONS,cipher:"AES-256-GCM",salt:b64(salt),iv:b64(iv),ciphertext:b64(ciphertext)});
}
export async function decryptWorkspace(raw,pass){
  passphraseCheck(pass);const e=parseEnvelope(raw),key=await keyFor(pass,e.salt);
  let clear;try{clear=await requireCrypto().subtle.decrypt({name:"AES-GCM",iv:e.iv,additionalData:aad,tagLength:128},key,e.ciphertext);}catch{throw new Error("Could not unlock snapshot: incorrect passphrase or altered encrypted data.");}
  return parseBundle(decoder.decode(clear));
}
export function syncEndpoint(value){
  const u=new URL(String(value).trim());
  const loop=["localhost","127.0.0.1","[::1]"].includes(u.hostname);
  if((u.protocol!=="https:"&&!(loop&&u.protocol==="http:"))||u.username||u.password||u.search||u.hash||!["","/","/v1/vault"].includes(u.pathname))throw new Error("Enter the approved HTTPS sync server origin (HTTP only on localhost for testing).");
  u.pathname="/v1/vault";return u.href;
}
async function syncRequest(endpoint,token,method,body,fetcher=fetch){
  const url=syncEndpoint(endpoint);
  if(typeof token!=="string"||!(/^[A-Za-z0-9_-]{32,128}$/).test(token))throw new Error("Enter the server access token (32–128 URL-safe characters).");
  const headers={Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})};
  const res=await fetcher(url,{method,headers,body:body?JSON.stringify(body):undefined,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(30000)});
  if(res.status===409)throw new Error("Remote version changed. Check and restore/review the newer snapshot before retrying; no overwrite occurred.");
  if(!res.ok)throw new Error("Sync server returned HTTP "+res.status+". Check server, token and allowed origin.");
  const length=Number(res.headers?.get?.("content-length")||0);if(length>MAX_ENVELOPE_BYTES+1024)throw new Error("Sync response exceeds the supported size.");
  const raw=await res.text();if(encoder.encode(raw).length>MAX_ENVELOPE_BYTES+1024)throw new Error("Sync response exceeds the supported size.");
  let result;try{result=JSON.parse(raw);}catch{throw new Error("Invalid sync response.");}
  if(!Number.isSafeInteger(result?.revision)||result.revision<0)throw new Error("Invalid sync revision.");
  return result;
}
export async function readRemote(endpoint,token,fetcher){
  const r=await syncRequest(endpoint,token,"GET",null,fetcher);
  if(r.envelope===null)return r;
  if(r.revision<1||typeof r.envelope!=="string")throw new Error("Invalid remote snapshot.");
  parseEnvelope(r.envelope);return r;
}
export async function writeRemote(endpoint,token,revision,envelope,fetcher){
  if(!Number.isSafeInteger(revision)||revision<0)throw new Error("Check the remote version first.");
  parseEnvelope(envelope);
  const r=await syncRequest(endpoint,token,"PUT",{expected_revision:revision,envelope},fetcher);
  if(r.revision!==revision+1)throw new Error("Unexpected remote revision. Check the server before trying again.");
  return r;
}

export async function deleteRemote(endpoint,token,revision,fetcher){
  if(!Number.isSafeInteger(revision)||revision<1)throw new Error("Check an existing remote version first.");
  const r=await syncRequest(endpoint,token,"DELETE",{expected_revision:revision},fetcher);
  if(r.revision!==revision+1)throw new Error("Unexpected remote revision. Check the server before trying again.");
  return r;
}
