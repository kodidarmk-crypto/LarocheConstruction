import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { getAdminSession, requireAdmin, consumeRateLimit, errorJson, json, readFormDataLimited, readJsonLimited, sameOrigin } from '@/lib/server/security';
import { getSupabaseAdmin, getSupabasePublicKey } from '@/lib/server/supabase';
import { listPublicVideos } from '@/lib/server/youtube';
import { sendGmail } from '@/lib/server/integrations';
import { notifyIndexNow } from '@/lib/server/indexnow';

const loginSchema = z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(1).max(256), pin: z.string().regex(/^\d{6}$/) }).strict();
const idSchema = z.string().uuid();
const networks = ['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x'] as const;
const categories = ['residential', 'commercial', 'industrial', 'civil', 'renovation', 'management'] as const;
const surfaces = ['under-100', '100-200', '200-300', 'over-300'] as const;
const quizCriteriaValues: Record<string, string[]> = {
  finish: ['essential', 'comfort', 'premium'],
  location: ['douala', 'other-cameroon', 'other'],
  bedrooms: ['1-2', '3', '4-plus'],
  bathrooms: ['1-2', '3', '4-plus'],
  'main-room': ['living', 'living-dining', 'open-plan'],
  activity: ['office', 'retail', 'hospitality'],
  'commercial-levels': ['one', 'two', 'multi'],
  parking: ['none', 'standard', 'large'],
  'industrial-use': ['warehouse', 'workshop', 'technical'],
  'industrial-levels': ['single', 'mixed'],
  'industrial-constraint': ['structure', 'logistics', 'security'],
  'renovation-building': ['house', 'apartment', 'commercial-building'],
  'renovation-scope': ['interior', 'complete', 'extension'],
  'renovation-state': ['light', 'heavy'],
  'civil-work': ['foundation', 'road', 'network'],
  'civil-terrain': ['accessible', 'difficult'],
  'civil-scale': ['local', 'large'],
  'management-mission': ['planning', 'coordination', 'complete'],
  'management-phase': ['idea', 'studies', 'construction'],
};
const quizCriteriaByCategory: Record<typeof categories[number], string[]> = {
  residential: ['bedrooms', 'bathrooms', 'main-room'],
  commercial: ['activity', 'commercial-levels', 'parking'],
  industrial: ['industrial-use', 'industrial-levels', 'industrial-constraint'],
  civil: ['civil-work', 'civil-terrain', 'civil-scale'],
  renovation: ['renovation-building', 'renovation-scope', 'renovation-state'],
  management: ['management-mission', 'management-phase'],
};
const DEFAULT_PROFILE = {
  email: 'larocheconstruction19@gmail.com',
  phone: '+237 656 70 80 07',
  address: 'Makepe, Douala, Cameroun',
  whatsapp: 'https://wa.me/237656708007',
};

function isPublicSiteUrlConfigured() {
  try {
    const url = new URL(process.env.SITE_URL || '');
    return url.protocol === 'https:' && url.pathname === '/' && !url.search && !url.hash && !['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(url.hostname);
  } catch {
    return false;
  }
}

function text(form: FormData, key: string, max = 1000) { return String(form.get(key) || '').trim().slice(0, max); }
function safeDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null; }
function slugify(value: string) {
  const base = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  return `${base || 'plan'}-${randomUUID().slice(0, 8)}`;
}

async function takeJson(request: NextRequest, maxBytes = 32_000) {
  const body = await readJsonLimited(request, maxBytes);
  if (!body.ok) return { data: null as unknown, response: errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Corps JSON invalide.', body.reason === 'too_large' ? 413 : 400) };
  return { data: body.data, response: null as Response | null };
}

type AdminGate = { admin: { userId: string; email: string } | null; response: Response | null };
async function requireAdminResponse(): Promise<AdminGate> {
  const admin = await requireAdmin();
  return admin ? { admin, response: null } : { admin: null, response: errorJson('Authentification administrateur requise.', 401) };
}

export async function handleAdminGet(request: NextRequest, segments: string[]) {
  if (segments.length === 1 && segments[0] === 'session') {
    const auth = await requireAdminResponse();
    return auth.response || json({ authenticated: true, email: auth.admin?.email || '' });
  }
  const auth = await requireAdminResponse();
  if (auth.response) return auth.response;
  const db = getSupabaseAdmin();
  const route = segments.join('/');

  if (route === 'stats') {
    const [stats, plans, news, subscribers, orders] = await Promise.all([
      db.from('site_stats').select('*').eq('id', true).maybeSingle(),
      db.from('plans').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      db.from('news').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      db.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      db.from('plan_orders').select('id', { count: 'exact', head: true }).eq('status', 'paid'),
    ]);
    if (stats.error) return errorJson('Les statistiques sont indisponibles.', 503);
    return json({ ...(stats.data || {}), counts: { plans: plans.count || 0, news: news.count || 0, subscribers: subscribers.count || 0, payments: orders.count || 0 } });
  }

  if (route === 'project-leads') {
    const { data, error } = await db.from('project_leads').select('id,first_name,last_name,email,phone,budget,estimate_amount,quiz,telegram_status,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return errorJson('Les demandes de projet sont indisponibles.', 503);
    return json(data || []);
  }

  if (route === 'orders') {
    const { data, error } = await db.from('plan_orders').select('id,plan_id,name,email,phone,amount,currency,status,delivery_status,created_at,plan:plans(name)').order('created_at', { ascending: false }).limit(500);
    if (error) return errorJson('Les commandes sont indisponibles.', 503);
    return json(data || []);
  }

  if (route === 'plans') {
    const { data, error } = await db.from('plans').select('id,slug,name,type,surface,surfaces,quiz_criteria,price,description,status,cover_path,pdf_path,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return errorJson('La liste des plans est indisponible.', 503);
    return json((data || []).map((item) => ({ ...item, pdf_available: Boolean(item.pdf_path), cover_path: item.cover_path ? db.storage.from('site-media').getPublicUrl(item.cover_path).data.publicUrl : '' })));
  }

  if (route === 'news') {
    const { data, error } = await db.from('news').select('id,title,category,summary,content,location,image_path,published_on,status,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return errorJson('La liste des actualités est indisponible.', 503);
    return json((data || []).map((item) => ({ ...item, date: item.published_on, image: item.image_path ? db.storage.from('site-media').getPublicUrl(item.image_path).data.publicUrl : '' })));
  }

  if (route === 'videos') {
    try { return json(await listPublicVideos()); }
    catch { return errorJson('La liste des vidéos est indisponible.', 503); }
  }

  if (route === 'newsletter/subscribers') {
    const { data, error } = await db.from('newsletter_subscribers').select('id,email,source,status,consented_at,created_at').order('created_at', { ascending: false }).limit(1000);
    if (error) return errorJson('La liste des abonnés à la newsletter est indisponible.', 503);
    return json((data || []).map((item) => ({ ...item, createdAt: item.created_at })));
  }

  if (route === 'settings') {
    const { data, error } = await db.from('site_settings').select('key,value').in('key', ['contact', 'social_links', 'youtube_channel']);
    if (error) return errorJson('Les paramètres sont indisponibles.', 503);
    const settings = Object.fromEntries((data || []).map((row) => [row.key, row.value as Record<string, unknown>]));
    const channel = settings.youtube_channel || {};
    return json({
      ...DEFAULT_PROFILE,
      ...((settings.contact || {}) as object),
      ...((settings.social_links || {}) as object),
      youtubeChannelId: String(channel.id || process.env.YOUTUBE_CHANNEL_ID || ''),
      youtubeChannelUrl: String(channel.url || ''),
    });
  }

  if (route === 'filter-settings') {
    const { data, error } = await db.from('site_settings').select('value').eq('key', 'filter_settings').maybeSingle();
    if (error) return errorJson('Les paramètres du filtre sont indisponibles.', 503);
    return json(data?.value || {});
  }

  if (route === 'integrations') {
    const { data: channelRow } = await db.from('site_settings').select('value').eq('key', 'youtube_channel').maybeSingle();
    const channel = channelRow?.value as Record<string, unknown> | null;
    const base = process.env.SASPAY_API_BASE_URL || 'https://sandbox-api.saspay.me/api/v1';
    const sandbox = base.includes('sandbox-api.saspay.me');
    return json({
      saspay: { configured: Boolean(process.env.SASPAY_API_KEY && process.env.SASPAY_WEBHOOK_SECRET), environment: sandbox ? 'sandbox' : 'production' },
      youtube: { configured: Boolean(channel?.id || process.env.YOUTUBE_CHANNEL_ID) },
      telegram: { configured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) },
      gmail: { configured: Boolean(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN && process.env.GMAIL_SENDER) },
      supabase: { configured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) },
      seo: {
        siteUrl: { configured: isPublicSiteUrlConfigured() },
        google: { configured: Boolean(process.env.GOOGLE_SITE_VERIFICATION) },
        bing: { configured: Boolean(process.env.BING_SITE_VERIFICATION) },
        indexNow: { configured: Boolean(process.env.INDEXNOW_API_KEY) },
      },
      mode: process.env.NODE_ENV === 'production' ? 'production' : 'local',
    });
  }

  return errorJson('Route admin introuvable.', 404);
}

export async function handleAdminPost(request: NextRequest, segments: string[]) {
  if (!sameOrigin(request)) return errorJson('Origine de requête refusée.', 403);
  const route = segments.join('/');
  if (route === 'login') return login(request);
  if (route === 'logout') {
    const session = await getAdminSession();
    session.destroy();
    return json({ ok: true });
  }
  const auth = await requireAdminResponse();
  if (auth.response) return auth.response;
  if (route === 'plans') return savePlan(request, auth.admin!.userId);
  if (route === 'news') return saveNews(request);
  if (route === 'videos') return saveVideo(request);
  if (route === 'newsletter/test') return sendNewsletterTest(request);
  return errorJson('Route admin introuvable.', 404);
}

export async function handleAdminPut(request: NextRequest, segments: string[]) {
  if (!sameOrigin(request)) return errorJson('Origine de requête refusée.', 403);
  const auth = await requireAdminResponse();
  if (auth.response) return auth.response;
  const route = segments.join('/');
  const db = getSupabaseAdmin();

  if (route === 'stats') {
    const body = await takeJson(request);
    if (body.response) return body.response;
    const schema = z.object({ projects: z.coerce.number().int().min(0).max(1_000_000), experience: z.coerce.number().int().min(0).max(300), collaborators: z.coerce.number().int().min(0).max(1_000_000), cities: z.coerce.number().int().min(0).max(1_000_000), clients: z.coerce.number().int().min(0).max(1_000_000) }).strict();
    const parsed = schema.safeParse(body.data);
    if (!parsed.success) return errorJson('Chiffres invalides.', 400);
    const { error } = await db.from('site_stats').update(parsed.data).eq('id', true);
    if (error) return errorJson('Les chiffres n’ont pas pu être enregistrés.', 503);
    return json({ ok: true });
  }

  if (route === 'settings') return updateSettings(request, auth.admin!.userId);
  if (route === 'filter-settings') return updateFilterSettings(request, auth.admin!.userId);

  if (segments[0] === 'plans' && segments.length === 2) {
    const id = idSchema.safeParse(segments[1]);
    if (!id.success) return errorJson('Plan introuvable.', 404);
    return savePlan(request, auth.admin!.userId, id.data);
  }

  if (segments[0] === 'news' && segments.length === 2) {
    const id = idSchema.safeParse(segments[1]);
    if (!id.success) return errorJson('Actualité introuvable.', 404);
    const body = await takeJson(request, 8_000);
    if (body.response) return body.response;
    const parsed = z.object({ status: z.enum(['published', 'hidden']) }).strict().safeParse(body.data);
    if (!parsed.success) return errorJson('Statut d’actualité invalide.', 400);
    const { error } = await db.from('news').update({ status: parsed.data.status }).eq('id', id.data);
    if (error) return errorJson('Le statut de l’actualité n’a pas été modifié.', 503);
    await notifyIndexNow(['/page/news.html']);
    return json({ ok: true });
  }

  return errorJson('Route admin introuvable.', 404);
}

export async function handleAdminDelete(request: NextRequest, segments: string[]) {
  if (!sameOrigin(request)) return errorJson('Origine de requête refusée.', 403);
  const auth = await requireAdminResponse();
  if (auth.response) return auth.response;
  const db = getSupabaseAdmin();
  if (segments[0] === 'newsletter' && segments[1] === 'subscribers' && segments.length === 3) {
    const id = idSchema.safeParse(segments[2]);
    if (!id.success) return errorJson('Abonné introuvable.', 404);
    const { error } = await db.from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribe_token_hash: null }).eq('id', id.data);
    if (error) return errorJson('Le retrait n’a pas été enregistré.', 503);
    return json({ ok: true });
  }
  if (segments[0] === 'plans' && segments.length === 2) {
    const id = idSchema.safeParse(segments[1]);
    if (!id.success) return errorJson('Plan introuvable.', 404);
    const { data: plan } = await db.from('plans').select('cover_path,pdf_path').eq('id', id.data).maybeSingle();
    if (!plan) return errorJson('Plan introuvable.', 404);
    const { error } = await db.from('plans').delete().eq('id', id.data);
    if (error) return errorJson('Ce plan ne peut pas être supprimé (il peut être lié à une commande).', 409);
    if (plan.cover_path) await db.storage.from('site-media').remove([plan.cover_path]);
    if (plan.pdf_path) await db.storage.from('plans-private').remove([plan.pdf_path]);
    await notifyIndexNow(['/page/plans.html']);
    return json({ ok: true });
  }
  return errorJson('Route admin introuvable.', 404);
}

async function login(request: NextRequest) {
  if (!sameOrigin(request)) return errorJson('Origine de requête refusée.', 403);
  const body = await takeJson(request, 8_000);
  if (body.response) return body.response;
  const parsed = loginSchema.safeParse(body.data);
  if (!parsed.success) return errorJson('Connexion invalide.', 401);
  const key = `${parsed.data.email}`;
  const limited = await consumeRateLimit(request, 'admin_login', 5, 900, key);
  if (limited === null) return errorJson('Le service de connexion est temporairement indisponible.', 503);
  if (!limited) return errorJson('Trop de tentatives. Réessayez dans 15 minutes.', 429);

  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return errorJson('La connexion administrateur n’est pas configurée.', 503);
  const client = createClient(supabaseUrl, getSupabasePublicKey(), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error || !data.user) return errorJson('Identifiants administrateur incorrects.', 401);
  const db = getSupabaseAdmin();
  const { data: adminUser, error: adminError } = await db.from('admin_users').select('user_id').eq('user_id', data.user.id).maybeSingle();
  if (adminError || !adminUser) { await client.auth.signOut(); return errorJson('Identifiants administrateur incorrects.', 401); }
  const { data: pinValid, error: pinError } = await db.rpc('verify_admin_pin_public', { requested_user_id: data.user.id, requested_pin: parsed.data.pin });
  await client.auth.signOut();
  if (pinError || pinValid !== true) return errorJson('Identifiants administrateur incorrects.', 401);
  const session = await getAdminSession();
  session.adminUserId = data.user.id;
  session.adminEmail = data.user.email || parsed.data.email;
  await session.save();
  return json({ ok: true });
}

function fileValue(form: FormData, name: string) {
  const value = form.get(name);
  return value instanceof File && value.size > 0 ? value : null;
}

async function inspectUpload(file: File, kind: 'pdf' | 'image') {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (kind === 'pdf') {
    if (bytes.length > 3_600_000 || !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return null;
    return { bytes, mime: 'application/pdf', extension: 'pdf' };
  }
  if (bytes.length > 2_000_000) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { bytes, mime: 'image/jpeg', extension: 'jpg' };
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { bytes, mime: 'image/png', extension: 'png' };
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { bytes, mime: 'image/webp', extension: 'webp' };
  if (bytes.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(bytes.toString('ascii', 8, 32))) return { bytes, mime: 'image/avif', extension: 'avif' };
  return null;
}

async function uploadFile(file: File, bucket: string, prefix: string, kind: 'pdf' | 'image') {
  const inspected = await inspectUpload(file, kind);
  if (!inspected) return { error: true as const, path: null };
  const path = `${prefix}/${randomUUID()}.${inspected.extension}`;
  const { error } = await getSupabaseAdmin().storage.from(bucket).upload(path, inspected.bytes, { contentType: inspected.mime, upsert: false });
  if (error) return { error: true as const, path: null };
  return { error: false as const, path };
}

async function formData(request: NextRequest) {
  const body = await readFormDataLimited(request, 4_000_000);
  if (!body.ok) return { ok: false as const, response: errorJson(body.reason === 'too_large' ? 'Le formulaire ou les fichiers dépassent la limite de 4 Mo.' : 'Le formulaire multipart est invalide.', body.reason === 'too_large' ? 413 : 400) };
  return { ok: true as const, data: body.data };
}

async function savePlan(request: NextRequest, adminUserId: string, id?: string) {
  const parsed = await formData(request);
  if (!parsed.ok) return parsed.response;
  const form = parsed.data;
  const name = text(form, 'name', 160);
  const type = text(form, 'type', 40);
  const surface = text(form, 'surface', 40);
  const description = text(form, 'description', 4000);
  const price = Number(text(form, 'price', 20));
  const status = text(form, 'status', 20) || 'hidden';
  if (!name || !categories.includes(type as typeof categories[number]) || !surfaces.includes(surface as typeof surfaces[number]) || !Number.isSafeInteger(price) || price < 0 || price > 1_000_000_000 || !['published', 'hidden'].includes(status)) {
    return errorJson('Vérifiez le nom, la catégorie, la surface, le prix et le statut du plan.', 400);
  }
  let criteriaInput: unknown;
  try { criteriaInput = JSON.parse(text(form, 'quiz_criteria', 4000) || '{}'); }
  catch { return errorJson('Les critères associés au plan sont invalides.', 400); }
  const parsedCriteria = z.record(z.string(), z.string().max(40)).safeParse(criteriaInput);
  if (!parsedCriteria.success) return errorJson('Les critères associés au plan sont invalides.', 400);
  const allowedCriteria = new Set(['finish', 'location', ...quizCriteriaByCategory[type as typeof categories[number]]]);
  const quizCriteria: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsedCriteria.data)) {
    if (!allowedCriteria.has(key) || !quizCriteriaValues[key]?.includes(value)) {
      return errorJson('Un critère ne correspond pas au type de plan sélectionné.', 400);
    }
    quizCriteria[key] = value;
  }
  const db = getSupabaseAdmin();
  let existing: { cover_path: string | null; pdf_path: string | null } | null = null;
  if (id) {
    const result = await db.from('plans').select('cover_path,pdf_path').eq('id', id).maybeSingle();
    existing = result.data;
    if (result.error || !existing) return errorJson('Plan introuvable.', 404);
  }
  let coverPath = existing?.cover_path || null;
  let pdfPath = existing?.pdf_path || null;
  const coverFile = fileValue(form, 'cover');
  const pdfFile = fileValue(form, 'pdf');
  if (coverFile) {
    const uploaded = await uploadFile(coverFile, 'site-media', `plans/${id || randomUUID()}/cover`, 'image');
    if (uploaded.error) return errorJson('Image invalide (JPEG, PNG, WebP ou AVIF, 2 Mo maximum).', 400);
    coverPath = uploaded.path;
  }
  if (pdfFile) {
    const uploaded = await uploadFile(pdfFile, 'plans-private', `plans/${id || randomUUID()}/pdf`, 'pdf');
    if (uploaded.error) {
      if (coverPath && coverPath !== existing?.cover_path) await db.storage.from('site-media').remove([coverPath]);
      return errorJson('PDF invalide ou supérieur à 3,6 Mo.', 400);
    }
    pdfPath = uploaded.path;
  }
  if (status === 'published' && !pdfPath) {
    if (coverPath && coverPath !== existing?.cover_path) await db.storage.from('site-media').remove([coverPath]);
    if (pdfPath && pdfPath !== existing?.pdf_path) await db.storage.from('plans-private').remove([pdfPath]);
    return errorJson('Ajoutez le PDF avant de publier le plan afin d’éviter toute commande non livrable.', 400);
  }
  const values = { name, type, surface, surfaces: [surface], quiz_criteria: quizCriteria, price, description, status, cover_path: coverPath, pdf_path: pdfPath };
  const result = id
    ? await db.from('plans').update(values).eq('id', id).select('id').single()
    : await db.from('plans').insert({ ...values, slug: slugify(name) }).select('id').single();
  if (result.error) return errorJson('Le plan n’a pas pu être enregistré.', 503);
  if (existing?.cover_path && coverPath !== existing.cover_path) await db.storage.from('site-media').remove([existing.cover_path]);
  if (existing?.pdf_path && pdfPath !== existing.pdf_path) await db.storage.from('plans-private').remove([existing.pdf_path]);
  await notifyIndexNow(['/page/plans.html']);
  return json({ ok: true, id: result.data.id }, id ? 200 : 201);
}

async function saveNews(request: NextRequest) {
  const parsed = await formData(request);
  if (!parsed.ok) return parsed.response;
  const form = parsed.data;
  const title = text(form, 'title', 220);
  const category = text(form, 'category', 80) || 'Actualité';
  const summary = text(form, 'summary', 4000);
  const content = text(form, 'content', 20_000) || summary;
  const date = safeDate(text(form, 'date', 10));
  const location = text(form, 'location', 180) || null;
  const status = text(form, 'status', 20) || 'hidden';
  if (!title || !summary || !date || !['published', 'hidden'].includes(status)) return errorJson('Vérifiez le titre, le résumé, la date et le statut.', 400);
  let imagePath: string | null = null;
  const image = fileValue(form, 'image');
  if (image) {
    const uploaded = await uploadFile(image, 'site-media', `news/${randomUUID()}`, 'image');
    if (uploaded.error) return errorJson('Image invalide (JPEG, PNG, WebP ou AVIF, 2 Mo maximum).', 400);
    imagePath = uploaded.path;
  }
  const { data, error } = await getSupabaseAdmin().from('news').insert({ title, category, summary, content, location, image_path: imagePath, published_on: date, status }).select('id').single();
  if (error) {
    if (imagePath) await getSupabaseAdmin().storage.from('site-media').remove([imagePath]);
    return errorJson('L’actualité n’a pas pu être enregistrée.', 503);
  }
  if (status === 'published') await notifyIndexNow(['/page/news.html']);
  return json({ ok: true, id: data.id }, 201);
}

async function sendNewsletterTest(request: NextRequest) {
  const body = await takeJson(request, 4_000);
  if (body.response) return body.response;
  const parsed = z.object({ email: z.string().email().max(254) }).strict().safeParse(body.data);
  if (!parsed.success) return errorJson('Adresse email invalide.', 400);
  try {
    const result = await sendGmail({ to: parsed.data.email, subject: 'Test de configuration email — Laroche Construction', text: 'Ceci est un message de test initié par un administrateur Laroche Construction. Aucune campagne newsletter n’a été envoyée.' });
    if (!result.sent) return errorJson('La configuration Gmail côté serveur est incomplète.', 503);
    return json({ ok: true });
  } catch {
    return errorJson('Le message de test n’a pas pu être envoyé. Vérifiez la configuration Gmail côté serveur.', 502);
  }
}

async function saveVideo(request: NextRequest) {
  const body = await takeJson(request, 8_000);
  if (body.response) return body.response;
  const parsed = z.object({ url: z.string().url().max(500), title: z.string().trim().min(1).max(220), description: z.string().max(5000).optional(), date: z.string().optional(), status: z.enum(['published', 'hidden']).default('published') }).strict().safeParse(body.data);
  if (!parsed.success) return errorJson('Vérifiez le lien et le titre de la vidéo.', 400);
  let url: URL;
  try { url = new URL(parsed.data.url); } catch { return errorJson('Lien YouTube invalide.', 400); }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let videoId = '';
  if (host === 'youtu.be') videoId = url.pathname.split('/').filter(Boolean)[0] || '';
  else if (host === 'youtube.com' || host === 'm.youtube.com') {
    videoId = url.searchParams.get('v') || url.pathname.match(/\/(?:embed|shorts)\/([A-Za-z0-9_-]+)/)?.[1] || '';
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return errorJson('Identifiant vidéo YouTube invalide.', 400);
  const { error } = await getSupabaseAdmin().from('videos').upsert({
    youtube_id: videoId, title: parsed.data.title, description: parsed.data.description || '',
    published_at: safeDate(parsed.data.date || '') || null, status: parsed.data.status, synced_at: new Date().toISOString(),
  }, { onConflict: 'youtube_id' });
  if (error) return errorJson('La vidéo n’a pas pu être enregistrée.', 503);
  return json({ ok: true }, 201);
}

async function updateSettings(request: NextRequest, adminUserId: string) {
  const body = await takeJson(request, 16_000);
  if (body.response) return body.response;
  const parsed = z.record(z.string(), z.unknown()).safeParse(body.data);
  if (!parsed.success) return errorJson('Paramètres invalides.', 400);
  const input = parsed.data;
  const email = String(input.email || '').trim().toLowerCase();
  const phone = String(input.phone || '').trim().slice(0, 60);
  const address = String(input.address || '').trim().slice(0, 500);
  const whatsapp = String(input.whatsapp || '').trim();
  if (!z.string().email().safeParse(email).success || !phone || !address || (whatsapp && !/^https:\/\//i.test(whatsapp))) return errorJson('Vérifiez les coordonnées du site.', 400);
  const social: Record<string, string> = {};
  for (const network of networks) {
    const value = String(input[network] || '').trim();
    if (!value) continue;
    if (!/^https:\/\//i.test(value) || value.length > 1000) return errorJson(`URL invalide pour ${network}.`, 400);
    social[network] = value;
  }
  const channelId = String(input.youtubeChannelId || '').trim();
  const channelUrl = String(input.youtubeChannelUrl || '').trim();
  if (channelId && !/^UC[A-Za-z0-9_-]{20,30}$/.test(channelId)) return errorJson('Identifiant YouTube invalide.', 400);
  if (channelUrl && !/^https:\/\/(www\.)?youtube\.com\/(channel\/UC[A-Za-z0-9_-]{20,30}|@[A-Za-z0-9_.-]{3,})\/?$/i.test(channelUrl)) return errorJson('URL de chaîne YouTube invalide.', 400);
  const db = getSupabaseAdmin();
  const { error: profileError } = await db.from('site_settings').upsert({ key: 'contact', value: { email, phone, address, whatsapp }, updated_by: adminUserId }, { onConflict: 'key' });
  if (profileError) return errorJson('Les coordonnées n’ont pas pu être enregistrées.', 503);
  const { error: linksError } = await db.from('site_settings').upsert({ key: 'social_links', value: social, updated_by: adminUserId }, { onConflict: 'key' });
  if (linksError) return errorJson('Les réseaux sociaux n’ont pas pu être enregistrés.', 503);
  const channelValue = { id: channelId, url: channelUrl };
  const { error: channelError } = await db.from('site_settings').upsert({ key: 'youtube_channel', value: channelValue, updated_by: adminUserId }, { onConflict: 'key' });
  if (channelError) return errorJson('La chaîne YouTube n’a pas pu être enregistrée.', 503);
  for (const network of networks) {
    if (social[network]) {
      const { error } = await db.from('social_links').upsert({ network, url: social[network], enabled: true, updated_by: adminUserId }, { onConflict: 'network' });
      if (error) return errorJson('Un lien social n’a pas pu être enregistré.', 503);
    } else {
      await db.from('social_links').delete().eq('network', network);
    }
  }
  return json({ ok: true });
}

async function updateFilterSettings(request: NextRequest, adminUserId: string) {
  const body = await takeJson(request, 16_000);
  if (body.response) return body.response;
  const input = z.record(z.string(), z.unknown()).safeParse(body.data);
  if (!input.success) return errorJson('Paramètres du filtre invalides.', 400);
  const allowed = ['types', 'surfaces', 'residential', 'other-services'];
  const value: Record<string, string> = {};
  for (const name of allowed) {
    const field = String(input.data[name] || '').trim();
    if (field.length > 5000) return errorJson('Un champ de filtre est trop long.', 400);
    value[name] = field;
  }
  const { error } = await getSupabaseAdmin().from('site_settings').upsert({ key: 'filter_settings', value, updated_by: adminUserId }, { onConflict: 'key' });
  if (error) return errorJson('Les paramètres du filtre n’ont pas pu être enregistrés.', 503);
  return json({ ok: true });
}
