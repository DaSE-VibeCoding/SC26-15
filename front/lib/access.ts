export const ACCESS_COOKIE_NAME = "nutrichat_access";
export const ACCESS_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

const encoder = new TextEncoder();

export type AccessRole = "visitor" | "admin";

export type AccessSession = {
  issuedAt: number;
  role: AccessRole;
};

function base64UrlEncode(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeText(value: string) {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecodeText(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");

  return atob(padded);
}

async function signPayload(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));

  return base64UrlEncode(signature);
}

export function getAccessConfig() {
  const accessCode = process.env.NUTRICHAT_ACCESS_CODE || "";
  const adminAccessCode = process.env.NUTRICHAT_ADMIN_ACCESS_CODE || "";
  const cookieSecret = process.env.NUTRICHAT_ACCESS_COOKIE_SECRET || "";

  return {
    accessCode,
    adminAccessCode,
    cookieSecret,
    isConfigured: Boolean(accessCode && cookieSecret)
  };
}

export async function createAccessToken(secret: string, role: AccessRole = "visitor") {
  const payload = base64UrlEncodeText(
    JSON.stringify({
      issuedAt: Date.now(),
      role
    } satisfies AccessSession)
  );
  const signature = await signPayload(payload, secret);

  return `${payload}.${signature}`;
}

export async function getAccessSession(token: string | undefined, secret: string): Promise<AccessSession | null> {
  if (!token || !secret) {
    return null;
  }

  const [payload, signature] = token.split(".");

  if (!payload || !signature) {
    return null;
  }

  const expectedSignature = await signPayload(payload, secret);

  if (signature !== expectedSignature) {
    return null;
  }

  let session: AccessSession;

  try {
    session = JSON.parse(base64UrlDecodeText(payload)) as AccessSession;
  } catch {
    return null;
  }

  if (!Number.isFinite(session.issuedAt) || !["visitor", "admin"].includes(session.role)) {
    return null;
  }

  const maxAgeMs = ACCESS_MAX_AGE_SECONDS * 1000;
  const isExpired = Date.now() - session.issuedAt > maxAgeMs;

  if (isExpired) {
    return null;
  }

  return session;
}

export async function verifyAccessToken(token: string | undefined, secret: string) {
  return Boolean(await getAccessSession(token, secret));
}

export function getCookieValue(cookieHeader: string | null, name: string) {
  if (!cookieHeader) {
    return undefined;
  }

  const cookies = cookieHeader.split(";").map((cookie) => cookie.trim());
  const match = cookies.find((cookie) => cookie.startsWith(`${name}=`));

  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}
