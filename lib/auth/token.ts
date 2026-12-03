import { isRole, normalizeRole, type Role } from "../db/types";

export interface SessionPayload {
  sub: string;
  email: string;
  role: Role;
  fullName: string;
  schoolId: string;
  exp: number;
}

export const SESSION_COOKIE_NAME = "premia_session";

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" &&
      (!secret || secret.length < 32 || /^(?:replace|change|example|your-|placeholder|premia.*local)/i.test(secret))) {
    throw new Error("A unique SESSION_SECRET of at least 32 characters is required in production.");
  }
  return secret || "premia-academy-local-dev-secret-2026-do-not-use-in-prod";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) base64 += "=";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/** Creates a signed JWT token using Web Crypto HMAC-SHA256. Works in Node & Edge Runtime. */
export async function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  ttlSeconds = 60 * 60 * 24 * 7
): Promise<string> {
  if (!isRole(payload.role)) throw new Error("Invalid role");
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const enc = new TextEncoder();
  const headerB64 = toBase64Url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(fullPayload)));
  const data = `${headerB64}.${payloadB64}`;

  const key = await getHmacKey(getSecret());
  const sigBuffer = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));

  return `${data}.${sigB64}`;
}

/** Verifies the JWT signature and expiry. Returns payload or null. Works in Node & Edge Runtime. */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const data = `${headerB64}.${payloadB64}`;

    const enc = new TextEncoder();
    const key = await getHmacKey(getSecret());
    const sigBytes = fromBase64Url(sigB64);

    // Ensure clean ArrayBuffer view for crypto.subtle.verify
    const sigCopy = new Uint8Array(sigBytes.length);
    sigCopy.set(sigBytes);

    const isValid = await crypto.subtle.verify("HMAC", key, sigCopy, enc.encode(data));
    if (!isValid) return null;

    const payloadJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const payload = JSON.parse(payloadJson) as SessionPayload;

    const role = normalizeRole(payload.role);
    if (!role) return null;

    if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return { ...payload, role };
  } catch {
    return null;
  }
}
