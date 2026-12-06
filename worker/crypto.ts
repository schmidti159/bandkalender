// Password hashing and token helpers using only WebCrypto (built into Workers).

export const PASSWORD_ALGO = "pbkdf2-sha256";
/** 100,000 is the maximum PBKDF2 iteration count supported by Cloudflare Workers. */
export const PASSWORD_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function randomHex(bytes: number): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Characters of event codes: lowercase letters and digits without look-alikes (0/o, 1/l/i). */
export const EVENT_CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const EVENT_CODE_LENGTH = 6;

/**
 * Random short code for an event's direct link (/termin/<code>). 31^6 ≈ 890 million codes, so collisions are
 * rare; the unique index catches them and the caller retries. Not a secret: the links only work after login.
 */
export function eventCode(): string {
  let code = "";
  while (code.length < EVENT_CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(EVENT_CODE_LENGTH))) {
      // 248 = 8 × 31: dropping the bytes above keeps every character equally likely.
      if (b < 248 && code.length < EVENT_CODE_LENGTH) code += EVENT_CODE_ALPHABET[b % 31];
    }
  }
  return code;
}

/** URL-safe random token (base64url, no padding). */
export function randomToken(bytes = 32): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BITS);
  return toHex(bits);
}

export interface PasswordRecord {
  algo: string;
  hash: string;
  salt: string;
  iterations: number;
}

export async function hashPassword(password: string): Promise<PasswordRecord> {
  const salt = randomHex(SALT_BYTES);
  const hash = await pbkdf2(password, fromHex(salt), PASSWORD_ITERATIONS);
  return { algo: PASSWORD_ALGO, hash, salt, iterations: PASSWORD_ITERATIONS };
}

export async function verifyPassword(password: string, record: PasswordRecord): Promise<boolean> {
  if (record.algo !== PASSWORD_ALGO) return false;
  const candidate = await pbkdf2(password, fromHex(record.salt), record.iterations);
  return timingSafeEqual(candidate, record.hash);
}

/** True when a stored hash uses older parameters and should be re-hashed after a successful login. */
export function needsRehash(record: PasswordRecord): boolean {
  return record.algo !== PASSWORD_ALGO || record.iterations !== PASSWORD_ITERATIONS;
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i]! ^ eb[i]!;
  return diff === 0;
}
