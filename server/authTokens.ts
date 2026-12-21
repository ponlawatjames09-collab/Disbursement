import crypto from 'crypto';
import type { UserRole } from '../src/types.ts';

export interface SessionPayload {
  username: string;
  fullName: string;
  nickname: string;
  role: UserRole;
  rowIndex: number;
  exp: number; // unix ms
}

// Keep signing secret strictly in memory if SESSION_SECRET env var isn't set.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function sign(data: string): string {
  return toBase64Url(
    crypto.createHmac('sha256', getSigningSecret()).update(data).digest()
  );
}

export function createSessionToken(user: {
  username: string;
  fullName: string;
  nickname: string;
  role: UserRole;
  rowIndex: number;
}): string {
  const payload: SessionPayload = {
    username: user.username,
    fullName: user.fullName,
    nickname: user.nickname,
    role: user.role,
    rowIndex: user.rowIndex,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = sign(encoded);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as SessionPayload;
    if (!parsed.username || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPin(inputPin: string, storedValue: string): boolean {
  const cleanStored = String(storedValue || '').replace(/^'/, '').trim();
  const cleanInput = String(inputPin || '').trim();
  if (!/^\d{4}$/.test(cleanInput)) return false;

  // Support hashed PINs stored as scrypt:<salt>:<hash>
  if (cleanStored.startsWith('scrypt:')) {
    const parts = cleanStored.split(':');
    if (parts.length !== 3) return false;
    const [, salt, storedHash] = parts;
    const derived = crypto.scryptSync(cleanInput, salt, 32);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }

  // Fallback for legacy plaintext 4-digit PINs entered directly into Google Sheets
  const normalized = /^\d{1,3}$/.test(cleanStored)
    ? cleanStored.padStart(4, '0')
    : cleanStored;
  const a = Buffer.from(cleanInput, 'utf8');
  const b = Buffer.from(normalized, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
