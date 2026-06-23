import type { AuthUser, Session } from "./types";

type OfflineProfile = {
  gmailId: string;
  user: AuthUser;
  token: string;
  salt: string;
  verifier: string;
  iterations: number;
  expiresAt: string;
  updatedAt: string;
};

const profilePrefix = "its-scan-offline-profile:";
const offlineSessionDays = 14;
const iterations = 150000;

function normalizeGmailId(gmailId: string) {
  return gmailId.trim().toLowerCase();
}

function profileKey(gmailId: string) {
  return `${profilePrefix}${normalizeGmailId(gmailId)}`;
}

function bytesToBase64(bytes: ArrayBuffer | Uint8Array) {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of array) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function deriveVerifier(password: string, salt: ArrayBuffer, gmailId: string, rounds: number) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Offline login is not available in this browser.");
  }

  const material = await subtle.importKey(
    "raw",
    new TextEncoder().encode(`${normalizeGmailId(gmailId)}:${password}`),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: rounds
    },
    material,
    256
  );

  return bytesToBase64(bits);
}

function safeReadProfile(gmailId: string): OfflineProfile | null {
  const raw = localStorage.getItem(profileKey(gmailId));
  if (!raw) return null;

  try {
    return JSON.parse(raw) as OfflineProfile;
  } catch {
    localStorage.removeItem(profileKey(gmailId));
    return null;
  }
}

function expiresAtFromNow() {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + offlineSessionDays);
  return expiresAt.toISOString();
}

function isOfflineProfileCurrent(profile: OfflineProfile) {
  return new Date(profile.expiresAt).getTime() > Date.now();
}

export function hasOfflineProfile(gmailId: string) {
  const profile = safeReadProfile(gmailId);
  return Boolean(profile && isOfflineProfileCurrent(profile));
}

export async function saveOfflineProfile(session: Session, password: string) {
  if (!password || !globalThis.crypto?.subtle) return;

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const verifier = await deriveVerifier(password, toArrayBuffer(salt), session.user.gmailId, iterations);
  const profile: OfflineProfile = {
    gmailId: normalizeGmailId(session.user.gmailId),
    user: session.user,
    token: session.token,
    salt: bytesToBase64(salt),
    verifier,
    iterations,
    expiresAt: expiresAtFromNow(),
    updatedAt: new Date().toISOString()
  };

  localStorage.setItem(profileKey(session.user.gmailId), JSON.stringify(profile));
}

export async function verifyOfflineLogin(gmailId: string, password: string): Promise<Session> {
  const profile = safeReadProfile(gmailId);
  if (!profile) {
    throw new Error("Offline login is not set up on this device. Sign in once with internet first.");
  }
  if (!isOfflineProfileCurrent(profile)) {
    throw new Error("Offline login expired. Reconnect and sign in again.");
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error("Offline login is not available in this browser.");
  }

  const verifier = await deriveVerifier(password, toArrayBuffer(base64ToBytes(profile.salt)), profile.gmailId, profile.iterations);
  if (verifier !== profile.verifier) {
    throw new Error("Invalid offline credentials.");
  }

  return {
    token: profile.token,
    user: profile.user
  };
}

export function removeOfflineProfile(gmailId: string) {
  localStorage.removeItem(profileKey(gmailId));
}
