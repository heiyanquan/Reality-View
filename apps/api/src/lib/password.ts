/**
 * 密码哈希：PBKDF2-HMAC-SHA256（WebCrypto 原生实现，零依赖）。
 * 存储格式：pbkdf2_sha256$<iterations>$<base64 salt>$<base64 hash>
 */

const ALGORITHM = "pbkdf2_sha256";
const SALT_BYTES = 16;
const KEY_BITS = 256;
export const DEFAULT_ITERATIONS = 100_000;
const MIN_ITERATIONS = 10_000;

/** 用于「用户不存在」时执行等价的哈希校验，降低时序侧信道泄露 */
export const DUMMY_PASSWORD_HASH =
  "pbkdf2_sha256$100000$ZHVtbXktc2FsdC1mb3ItdGltaW5nLWF0dGFjaw==$jI5mst326c1Ils3e7yUll8LNhzUwAobEXKvVR3jgxAw=";

const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 恒定时间比较，避免逐字节短路造成的时序差异 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export function resolveIterations(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_ITERATIONS;
  return Math.max(MIN_ITERATIONS, parsed);
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    KEY_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(
  password: string,
  iterations: number = DEFAULT_ITERATIONS,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, iterations);
  return `${ALGORITHM}$${iterations}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4) return false;

  const [algorithm, iterationsRaw, saltRaw, hashRaw] = parts;
  if (algorithm !== ALGORITHM) return false;

  const iterations = Number.parseInt(iterationsRaw ?? "", 10);
  if (!Number.isFinite(iterations) || iterations <= 0) return false;

  try {
    const salt = fromBase64(saltRaw ?? "");
    const expected = fromBase64(hashRaw ?? "");
    const actual = await derive(password, salt, iterations);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
