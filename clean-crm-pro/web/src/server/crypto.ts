import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function key(): Buffer {
  const k = process.env.APP_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error("APP_ENCRYPTION_KEY ontbreekt of is ongeldig (64 hexadecimale tekens nodig)");
  return Buffer.from(k, "hex");
}
export function encryptBuf(data: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), enc]);
}
export function decryptBuf(b: Buffer): Buffer {
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(1, 13));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]);
}
export const encrypt = (s: string) => encryptBuf(Buffer.from(s, "utf8")).toString("base64");
export const decrypt = (s: string) => decryptBuf(Buffer.from(s, "base64")).toString("utf8");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (n = 32) => randomBytes(n).toString("base64url");

const N = 1 << 15;
export function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((ok, no) => scrypt(pw.normalize("NFKC"), salt, 32, { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 }, (e, k) => e ? no(e) : ok(`scrypt$${N}$${salt.toString("base64")}$${k.toString("base64")}`)));
}
export function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [, n, s, h] = stored.split("$");
  const want = Buffer.from(h ?? "", "base64");
  if (!want.length) return Promise.resolve(false);
  return new Promise((ok) => scrypt(pw.normalize("NFKC"), Buffer.from(s, "base64"), want.length, { N: Number(n), r: 8, p: 1, maxmem: 128 * Number(n) * 8 * 2 }, (e, k) => ok(!e && timingSafeEqual(k, want))));
}
export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return "Kies een wachtwoord van minimaal 12 tekens";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return "Gebruik hoofdletters, kleine letters en minimaal één cijfer";
  return null;
}
// ── TOTP (RFC 6238) ──
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret(): string { let s = ""; for (const b of randomBytes(32)) s += B32[b & 31]; return s; }
function b32(s: string): Buffer { let bits = ""; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, "0"); return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))); }
export function totp(secret: string, t = Date.now(), step = 0): string {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000) + step));
  const h = createHmac("sha1", b32(secret)).update(buf).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
export const verifyTotp = (secret: string, code: string) => [-1, 0, 1].some((s) => totp(secret, Date.now(), s) === code.replace(/\s/g, ""));
/** Ondertekende verwijzing voor openbare, tijdelijke links. De sleutel is afgeleid, zodat hij nergens anders voor te gebruiken is. */
const mac = (purpose: string, s: string) => createHmac("sha256", createHmac("sha256", key()).update(`link:${purpose}`).digest()).update(s).digest("base64url");
export const signToken = (purpose: string, data: unknown, seconds: number) => { const s = Buffer.from(JSON.stringify([data, Math.floor(Date.now() / 1000) + seconds])).toString("base64url"); return `${s}.${mac(purpose, s)}`; };
export function readToken<T = unknown>(purpose: string, token: string): T | null {
  const [s, m] = token.split("."); if (!s || !m) return null; const a = Buffer.from(m), b = Buffer.from(mac(purpose, s)); if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { const [d, exp] = JSON.parse(Buffer.from(s, "base64url").toString()); return exp > Date.now() / 1000 ? (d as T) : null; } catch { return null; }
}
