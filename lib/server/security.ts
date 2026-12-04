import { createHmac } from 'node:crypto';
import { getIronSession, type SessionOptions } from 'iron-session';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/server/supabase';

export type AdminSessionData = {
  adminUserId?: string;
  adminEmail?: string;
};

function sessionOptions(): SessionOptions {
  const password = process.env.ADMIN_SESSION_SECRET;
  if (!password || password.length < 32) throw new Error('ADMIN_SESSION_SECRET must contain at least 32 characters.');
  return {
    password,
    cookieName: 'laroche_admin_session',
    ttl: 60 * 60 * 8,
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 8 },
  };
}

export async function getAdminSession() {
  return getIronSession<AdminSessionData>(await cookies(), sessionOptions());
}

export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session.adminUserId) return null;
  const { data, error } = await getSupabaseAdmin().from('admin_users').select('user_id').eq('user_id', session.adminUserId).maybeSingle();
  if (error || !data) { session.destroy(); return null; }
  return { userId: session.adminUserId, email: session.adminEmail || '' };
}

export function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function consumeRateLimit(request: NextRequest, bucket: string, limit: number, windowSeconds: number, extra = '') {
  const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
  const clientAddress = forwarded.split(',').at(-1)?.trim() || 'unknown';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const keyHash = createHmac('sha256', key).update(`${bucket}:${clientAddress}:${extra}`).digest('hex');
  const { data, error } = await getSupabaseAdmin().rpc('consume_rate_limit', { p_bucket: bucket, p_key_hash: keyHash, p_limit: limit, p_window_seconds: windowSeconds });
  return error ? null : data === true;
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
export function errorJson(message: string, status: number) { return json({ message }, status); }

export function requestBodyTooLarge(request: NextRequest, maxBytes = 32_000) {
  const length = Number(request.headers.get('content-length') || 0);
  return Number.isFinite(length) && length > maxBytes;
}

export async function readBytesLimited(request: NextRequest, maxBytes: number) {
  const length = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(length) && length > maxBytes) return { ok: false as const, reason: 'too_large' as const };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false as const, reason: 'invalid' as const };
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel().catch(() => undefined); return { ok: false as const, reason: 'too_large' as const }; }
      chunks.push(value);
    }
    return { ok: true as const, bytes: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total) };
  } catch { return { ok: false as const, reason: 'invalid' as const }; }
}

export async function readRawLimited(request: NextRequest, maxBytes: number) {
  const bytes = await readBytesLimited(request, maxBytes);
  if (!bytes.ok) return bytes;
  try { return { ok: true as const, body: new TextDecoder('utf-8', { fatal: true }).decode(bytes.bytes) }; }
  catch { return { ok: false as const, reason: 'invalid' as const }; }
}

export async function readJsonLimited(request: NextRequest, maxBytes: number) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('application/json')) return { ok: false as const, reason: 'invalid' as const };
  const raw = await readRawLimited(request, maxBytes);
  if (!raw.ok) return raw;
  try { return { ok: true as const, data: JSON.parse(raw.body) as unknown }; }
  catch { return { ok: false as const, reason: 'invalid' as const }; }
}

export async function readFormDataLimited(request: NextRequest, maxBytes: number) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data;')) return { ok: false as const, reason: 'invalid' as const };
  const bytes = await readBytesLimited(request, maxBytes);
  if (!bytes.ok) return bytes;
  try {
    const copy = new Request(request.url, { method: 'POST', headers: { 'content-type': contentType }, body: bytes.bytes });
    return { ok: true as const, data: await copy.formData() };
  } catch { return { ok: false as const, reason: 'invalid' as const }; }
}

export function cleanText(value: unknown, max = 500) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}
