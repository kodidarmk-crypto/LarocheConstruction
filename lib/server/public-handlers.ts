import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { cleanText, consumeRateLimit, errorJson, json, readJsonLimited, readRawLimited } from '@/lib/server/security';
import { getSupabaseAdmin } from '@/lib/server/supabase';
import { listPublicVideos } from '@/lib/server/youtube';
import { providerData, sendEmail, sendTelegramMessage, saspayRequest } from '@/lib/server/integrations';

const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const phoneSchema = z.string().trim().min(7).max(24).regex(/^\+?[0-9().\s-]+$/).refine((value) => {
  const digits = value.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15;
});
const newsletterSchema = z.object({
  email: emailSchema,
  source: z.enum(['website', 'plan-order', 'project-quiz', 'contact']).default('website'),
  consent: z.literal(true),
}).strict();
const leadSchema = z.object({
  contact: z.object({
    lastName: z.string().trim().min(1).max(120),
    firstName: z.string().trim().min(1).max(120),
    email: emailSchema,
    phone: phoneSchema,
    budget: z.coerce.number().int().nonnegative().max(2_000_000_000).optional(),
  }).strict(),
  estimate: z.object({ amount: z.coerce.number().int().nonnegative().max(2_000_000_000).optional(), display: z.string().max(100).optional() }).strict().default({}),
  quiz: z.record(z.string(), z.string().max(200)).default({}),
  newsletter_consent: z.boolean().default(false),
  }).strict();
// Pays ouverts au paiement mobile money chez SasPay (documentation officielle
// "Pays, réseaux et formats") + carte bancaire internationale (réseau global
// "card", conversion automatique par SasPay). Les plans sont tarifés en FCFA :
// pour les pays XOF/XAF le montant numérique est conservé, les autres pays
// passent par la carte.
const SASPAY_COUNTRIES: Record<string, { currency: string; label: string }> = {
  CM: { currency: 'XAF', label: 'Cameroun — Mobile Money (MTN, Orange)' },
  BJ: { currency: 'XOF', label: 'Bénin — Mobile Money (MTN, Moov, Celtiis)' },
  BF: { currency: 'XOF', label: 'Burkina Faso — Mobile Money (Orange, Moov)' },
  CI: { currency: 'XOF', label: 'Côte d’Ivoire — Mobile Money (Orange, MTN, Moov, Wave)' },
  ML: { currency: 'XOF', label: 'Mali — Mobile Money (Orange, Moov)' },
  NE: { currency: 'XOF', label: 'Niger — Mobile Money (Airtel)' },
  SN: { currency: 'XOF', label: 'Sénégal — Mobile Money (Orange, Wave, Free, Wizall)' },
  TG: { currency: 'XOF', label: 'Togo — Mobile Money (Moov, Togocel)' },
  CARD: { currency: 'XAF', label: 'Carte bancaire internationale (Visa / Mastercard)' },
};
const orderSchema = z.object({
  plan_id: z.string().uuid(),
  client_request_id: z.string().uuid(),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  name: z.string().trim().max(200).optional(),
  email: emailSchema,
  phone: z.union([phoneSchema, z.literal('')]).optional().default(''),
  country: z.enum(['CM', 'BJ', 'BF', 'CI', 'ML', 'NE', 'SN', 'TG', 'CARD']).default('CM'),
  payment_method: z.string().trim().max(40).optional(),
  plan_name: z.string().max(160).optional(),
  price: z.union([z.number(), z.string().max(30)]).optional(),
}).strict();
const planDownloadSchema = z.object({
  order_id: z.string().uuid(),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
}).strict();

async function rateLimited(request: NextRequest, bucket: string, limit: number, seconds: number, extra = '') {
  const result = await consumeRateLimit(request, bucket, limit, seconds, extra);
  if (result === null) return errorJson('Le service est temporairement indisponible. Réessayez plus tard.', 503);
  if (!result) return errorJson('Trop de tentatives. Veuillez réessayer plus tard.', 429);
  return null;
}

function publicAssetUrl(path: string | null, bucket: string) {
  if (!path) return null;
  if (/^(https?:\/\/|\.\.?\/|\/)/i.test(path)) return path;
  const supabase = getSupabaseAdmin();
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function handlePublicGet(request: NextRequest, segments: string[]) {
  if (segments[0] === 'health') return json({ ok: true, service: 'laroche-next', time: new Date().toISOString() });
  if (segments[0] === 'visit' && segments.length === 1) return recordVisit(request);
  const db = getSupabaseAdmin();

  if (segments[0] === 'public' && segments[1] === 'stats') {
    const { data, error } = await db.from('site_stats').select('projects,experience,collaborators,cities,clients').eq('id', true).maybeSingle();
    if (error) return errorJson('Les chiffres du site sont temporairement indisponibles.', 503);
    if (!data) return errorJson('Les chiffres du site ne sont pas encore configurés.', 503);
    return json(data, 200, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' });
  }

  if (segments[0] === 'public' && segments[1] === 'plans' && segments[3] === 'preview' && segments.length === 4) {
    const planId = z.string().uuid().safeParse(segments[2]);
    if (!planId.success) return errorJson('Plan introuvable.', 404);
    const limited = await rateLimited(request, 'plan-preview', 30, 3600, planId.data);
    if (limited) return limited;
    const { data: plan, error } = await db.from('plans')
      .select('pdf_path')
      .eq('id', planId.data)
      .eq('status', 'published')
      .maybeSingle();
    if (error) return errorJson('L’aperçu du plan est temporairement indisponible.', 503);
    if (!plan?.pdf_path) return errorJson('Ce plan n’est pas disponible pour l’aperçu.', 404);
    const { data: link, error: linkError } = await db.storage.from('plans-private').createSignedUrl(plan.pdf_path, 300);
    if (linkError || !link?.signedUrl) return errorJson('L’aperçu du plan est temporairement indisponible.', 503);
    return json({ preview_url: link.signedUrl });
  }

  if (segments[0] === 'public' && segments[1] === 'plans' && segments[3] === 'download' && segments.length === 4) {
    const planId = z.string().uuid().safeParse(segments[2]);
    if (!planId.success) return errorJson('Plan introuvable.', 404);
    const limited = await rateLimited(request, 'plan-download', 5, 3600, planId.data);
    if (limited) return limited;
    const { data: plan, error } = await db.from('plans').select('id,price,pdf_path,status').eq('id', planId.data).eq('status', 'published').maybeSingle();
    if (error || !plan || Number(plan.price) !== 0 || !plan.pdf_path) return errorJson('Ce plan gratuit n’est pas disponible.', 404);
    const { data: link, error: linkError } = await db.storage.from('plans-private').createSignedUrl(plan.pdf_path, 600);
    if (linkError || !link?.signedUrl) return errorJson('Le téléchargement est temporairement indisponible.', 503);
    return json({ download_url: link.signedUrl }, 200);
  }

  if (segments[0] === 'public' && segments[1] === 'plans') {
    const { data, error } = await db.from('public_plans').select('*').order('price', { ascending: true }).limit(200);
    if (error) return errorJson('Le catalogue de plans est temporairement indisponible.', 503);
    const plans = (data || []).map((item) => ({
      ...item,
      cover_path: publicAssetUrl(item.cover_path, 'site-media'),
      coverUrl: publicAssetUrl(item.cover_path, 'site-media'),
      surfaces: Array.isArray(item.surfaces) ? item.surfaces.join(' ') : '',
    }));
    return json(plans, 200, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' });
  }

  if (segments[0] === 'public' && segments[1] === 'news') {
    const { data, error } = await db.from('public_news').select('*').order('published_on', { ascending: false, nullsFirst: false }).limit(200);
    if (error) return errorJson('Les actualités sont temporairement indisponibles.', 503);
    const news = (data || []).map((item) => ({
      ...item,
      status: 'published',
      image: publicAssetUrl(item.image_path, 'site-media'),
      date: item.published_on,
      publishedAt: item.published_on,
      createdAt: item.created_at,
    }));
    return json(news, 200, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' });
  }

  if (segments[0] === 'public' && segments[1] === 'videos') {
    try {
      const videos = await listPublicVideos();
      return json(videos, 200, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' });
    } catch {
      return errorJson('Les vidéos sont temporairement indisponibles.', 503);
    }
  }

  if (segments[0] === 'public' && segments[1] === 'social-links') {
    const { data, error } = await db.from('public_social_links').select('network,url').order('network');
    if (error) return errorJson('Les liens sociaux sont temporairement indisponibles.', 503);
    return json(data || [], 200, { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' });
  }

  if (segments[0] === 'public' && segments[1] === 'settings') {
    const { data, error } = await db.from('site_settings').select('value').eq('key', 'social_links').maybeSingle();
    if (error) return errorJson('Les paramètres du site sont temporairement indisponibles.', 503);
    return json({ settings: data?.value || {} }, 200, { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' });
  }

  if (segments[0] === 'plan-orders' && segments[1] === 'status') return checkOrderStatus(request);
  return errorJson('Route introuvable.', 404);
}

// Beacon public de visites : chemin nettoyé, IP seulement hachée (jamais stockée
// en clair), limitation de débit stricte. Utilisé par le graphique admin.
async function recordVisit(request: NextRequest) {
  const limited = await rateLimited(request, 'site-visit', 120, 3600);
  if (limited) return limited;
  const rawPath = String(request.nextUrl.searchParams.get('path') || '/').slice(0, 300);
  let path = '/';
  try {
    const parsed = new URL(rawPath, 'https://larocheconstruction.vercel.app');
    path = parsed.pathname.slice(0, 300) || '/';
  } catch { /* chemin invalide : on conserve '/' */ }
  const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
  const clientAddress = forwarded.split(',').at(-1)?.trim() || 'unknown';
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || 'laroche-visit';
  const visitorHash = createHmac('sha256', secret).update(clientAddress).digest('hex');
  const { error } = await getSupabaseAdmin().from('site_visits').insert({ path, visitor_hash: visitorHash });
  if (error) return errorJson('Visite non enregistrée.', 503);
  return json({ ok: true });
}

async function saveNewsletter(email: string, source: string) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { error } = await getSupabaseAdmin().from('newsletter_subscribers').upsert({
    email, source, status: 'active', consented_at: new Date().toISOString(),
    consent_source: source, consent_version: 'privacy-2026-11-17', unsubscribe_token_hash: tokenHash,
  }, { onConflict: 'email' });
  return error ? null : { token };
}

async function sendNewsletterConfirmation(email: string, token: string) {
  const unsubscribeUrl = new URL('/page/newsletter-unsubscribe.html', siteBaseUrl());
  unsubscribeUrl.hash = new URLSearchParams({ token }).toString();
  return sendEmail({
    to: email, subject: 'Votre inscription à la newsletter Laroche Construction',
    text: `Merci de vous être inscrit(e) à la newsletter de Laroche Construction.\n\nCliquez ici pour vous désinscrire de la newsletter Laroche Construction :\n${unsubscribeUrl.toString()}\n\nSur la page qui s’ouvre, saisissez l’adresse email utilisée pour l’inscription et confirmez votre choix. Si vous n’êtes pas à l’origine de cette inscription, vous pouvez utiliser ce même lien.`,
  });
}

async function subscribeNewsletter(request: NextRequest) {
  const body = await readJsonLimited(request, 4_000);
  if (!body.ok) return errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Requête JSON invalide.', body.reason === 'too_large' ? 413 : 400);
  const limited = await rateLimited(request, 'newsletter', 8, 3600);
  if (limited) return limited;
  const input = newsletterSchema.safeParse(body.data);
  if (!input.success) return errorJson('Vérifiez votre adresse email et votre consentement.', 400);
  const subscription = await saveNewsletter(input.data.email, input.data.source);
  if (!subscription) return errorJson('L’inscription est temporairement indisponible.', 503);
  let emailSent = false;
  try { emailSent = (await sendNewsletterConfirmation(input.data.email, subscription.token)).sent; }
  catch { /* The consent is retained; email confirmation is best-effort until Gmail is configured. */ }
  return json({ ok: true, status: 'subscribed', email_sent: emailSent }, 200);
}

async function unsubscribeNewsletter(request: NextRequest) {
  const body = await readJsonLimited(request, 4_000);
  if (!body.ok) return errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Requête JSON invalide.', body.reason === 'too_large' ? 413 : 400);
  const parsed = z.object({
    email: emailSchema,
    confirmed: z.literal(true),
    token: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/),
  }).strict().safeParse(body.data);
  if (!parsed.success) return errorJson('Saisissez une adresse email valide et confirmez votre désinscription.', 400);
  const limited = await rateLimited(request, 'newsletter-unsubscribe', 10, 3600);
  if (limited) return limited;
  const db = getSupabaseAdmin();
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
  const { data, error } = await db.from('newsletter_subscribers')
    .update({ status: 'unsubscribed', unsubscribe_token_hash: null })
    .eq('email', parsed.data.email)
    .eq('status', 'active')
    .eq('unsubscribe_token_hash', tokenHash)
    .select('id')
    .maybeSingle();
  if (error) return errorJson('La désinscription est temporairement indisponible.', 503);
  if (data) return json({ ok: true, status: 'unsubscribed', message: 'Votre adresse a été désinscrite de la newsletter.' });
  return errorJson('Lien de désinscription invalide ou déjà utilisé. Ouvrez le lien personnel reçu par email.', 400);
}

function leadMessage(contact: z.infer<typeof leadSchema>['contact'], quiz: Record<string, string>, estimate: { display?: string }) {
  const answers = Object.entries(quiz).slice(0, 18).map(([key, value]) => `- ${cleanText(key, 60)} : ${cleanText(value, 180)}`);
  return [
    'Nouvelle demande de projet — Laroche Construction',
    `Nom : ${cleanText(contact.firstName, 100)} ${cleanText(contact.lastName, 100)}`,
    `Email : ${contact.email}`,
    `Téléphone : ${cleanText(contact.phone, 40)}`,
    `Budget communiqué : ${contact.budget ?? 'non indiqué'} FCFA`,
    `Estimation indicative affichée : ${cleanText(estimate.display || '', 100) || 'non disponible'}`,
    'Réponses :',
    ...answers,
  ].join('\n').slice(0, 3900);
}

async function submitProjectLead(request: NextRequest) {
  const body = await readJsonLimited(request, 20_000);
  if (!body.ok) return errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Requête JSON invalide.', body.reason === 'too_large' ? 413 : 400);
  const limited = await rateLimited(request, 'project-leads', 5, 3600);
  if (limited) return limited;
  const input = leadSchema.safeParse(body.data);
  if (!input.success) return errorJson('Veuillez vérifier vos coordonnées et les réponses du formulaire.', 400);
  const { contact, quiz, estimate, newsletter_consent } = input.data;
  const db = getSupabaseAdmin();
  const canonical = JSON.stringify({ contact, quiz });
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || 'development-only';
  const requestHash = createHmac('sha256', secret).update(canonical).digest('hex');
  const { data: claim, error: claimError } = await db.rpc('claim_project_request', { p_request_hash: requestHash });
  if (claimError) return errorJson('Votre demande ne peut pas être confirmée actuellement.', 503);
  if (claim?.claimed !== true) {
    if (claim?.status === 'sent') return json({ quote: { status: 'sent', duplicate: true }, newsletter: { status: 'not_requested' } });
    if (claim?.status === 'processing') return json({ quote: { status: 'processing' }, newsletter: { status: 'not_requested' } }, 202);
  }

  const { data: lead, error: leadError } = await db.from('project_leads').insert({
    first_name: contact.firstName,
    last_name: contact.lastName,
    email: contact.email,
    phone: contact.phone,
    budget: contact.budget ?? null,
    estimate_amount: estimate.amount ?? null,
    quiz,
    telegram_status: 'pending',
  }).select('id').single();
  if (leadError || !lead) {
    await db.rpc('complete_project_request', { p_request_hash: requestHash, p_sent: false });
    return errorJson('Votre demande n’a pas pu être enregistrée. Réessayez plus tard.', 503);
  }

  const message = leadMessage(contact, quiz, estimate);
  const emailTo = process.env.LEADS_NOTIFICATION_EMAIL;
  const notifications = await Promise.allSettled([
    sendTelegramMessage(message),
    emailTo ? sendEmail({ to: emailTo, subject: 'Nouvelle demande de projet', text: message, replyTo: contact.email }) : Promise.resolve({ configured: false, sent: false }),
  ]);
  const telegramSent = notifications[0].status === 'fulfilled' && notifications[0].value.sent;
  const gmailSent = notifications[1].status === 'fulfilled' && notifications[1].value.sent;
  await db.from('project_leads').update({ telegram_status: telegramSent ? 'sent' : 'failed' }).eq('id', lead.id);
  const sent = telegramSent || gmailSent;
  await db.rpc('complete_project_request', { p_request_hash: requestHash, p_sent: sent });

  let newsletter: { status: string; email_sent?: boolean } = { status: 'not_requested' };
  if (newsletter_consent) {
    const subscription = await saveNewsletter(contact.email, 'project-quiz');
    if (subscription) {
      let emailSent = false;
      try { emailSent = (await sendNewsletterConfirmation(contact.email, subscription.token)).sent; } catch { /* Confirmation email is best-effort. */ }
      newsletter = { status: 'subscribed', email_sent: emailSent };
    } else newsletter = { status: 'failed' };
  }
  return json({
    quote: { status: sent ? 'sent' : 'processing' },
    newsletter,
  }, sent ? 200 : 202);
}

function siteBaseUrl() {
  const value = process.env.SITE_URL || 'http://localhost:3000';
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('SITE_URL must use HTTPS outside local development.');
  }
  return url.origin;
}

function planDownloadSecret() {
  const secret = process.env.PLAN_DOWNLOAD_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Plan download secret is missing or too short.');
  return secret;
}

function orderAccessToken(orderId: string) {
  return createHmac('sha256', planDownloadSecret()).update(`order-status:v1:${orderId}`).digest('base64url');
}

function planDownloadToken(orderId: string) {
  return createHmac('sha256', planDownloadSecret()).update(`plan-download:v1:${orderId}`).digest('base64url');
}

function sha256Token(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function constantTimeTextEqual(value: string, expected: string) {
  const actualBytes = Buffer.from(value, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function tokenMatchesHash(token: string, expectedHash: string | null) {
  return Boolean(expectedHash && /^[a-f0-9]{64}$/.test(expectedHash) && constantTimeTextEqual(sha256Token(token), expectedHash));
}

function planDownloadPageUrl(orderId: string, token: string) {
  const url = new URL('/page/plan-download.html', siteBaseUrl());
  url.searchParams.set('order_id', orderId);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

async function ensurePlanDownloadLink(orderId: string) {
  let token: string;
  try { token = planDownloadToken(orderId); } catch { return null; }
  const tokenHash = sha256Token(token);
  const db = getSupabaseAdmin();
  const { error: writeError } = await db.from('plan_orders')
    .update({ download_token_hash: tokenHash })
    .eq('id', orderId).eq('status', 'paid').is('download_token_hash', null);
  if (writeError) return null;
  const { data, error } = await db.from('plan_orders')
    .select('download_token_hash,downloaded_at').eq('id', orderId).maybeSingle();
  if (error || !data || data.download_token_hash !== tokenHash) return null;
  return {
    url: planDownloadPageUrl(orderId, token),
    used: Boolean(data.downloaded_at),
  };
}

async function createPlanOrder(request: NextRequest) {
  const body = await readJsonLimited(request, 8_000);
  if (!body.ok) return errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Requête JSON invalide.', body.reason === 'too_large' ? 413 : 400);
  const limited = await rateLimited(request, 'plan-orders', 5, 3600);
  if (limited) return limited;
  const input = orderSchema.safeParse(body.data);
  if (!input.success) return errorJson('Vérifiez les informations du formulaire.', 400);

  const db = getSupabaseAdmin();
  const { data: plan, error: planError } = await db.from('plans')
    .select('id,name,price,pdf_path,status')
    .eq('id', input.data.plan_id)
    .eq('status', 'published')
    .maybeSingle();
  if (planError || !plan) return errorJson('Ce plan n’est plus disponible.', 404);

  if (Number(plan.price) === 0) {
    if (!plan.pdf_path) return errorJson('Le fichier de ce plan n’est pas encore disponible.', 409);
    const { data: link, error } = await db.storage.from('plans-private').createSignedUrl(plan.pdf_path, 600);
    if (error || !link?.signedUrl) return errorJson('Le téléchargement de ce plan est temporairement indisponible.', 503);
    return json({ download_url: link.signedUrl, free: true }, 200);
  }

  try { planDownloadSecret(); } catch {
    return errorJson('Le téléchargement sécurisé n’est pas configuré. Aucune commande payante ne peut être initiée.', 503);
  }

  const isCardOrder = input.data.payment_method === 'card' || input.data.country === 'CARD';
  if (!isCardOrder && !input.data.phone) return errorJson('Saisissez votre numéro Mobile Money.', 400);
  const phoneForDb = input.data.phone || '0000000000';

  const { data: order, error: orderError } = await db.from('plan_orders').insert({
    plan_id: plan.id,
    client_request_id: input.data.client_request_id,
    name: `${input.data.first_name} ${input.data.last_name}`.trim(),
    email: input.data.email,
    phone: phoneForDb,
    amount: Number(plan.price),
    currency: 'XAF',
    status: 'pending',
    delivery_status: 'pending',
  }).select('id,amount,currency').single();
  if (orderError || !order) {
    if (orderError?.code === '23505') {
      const { data: existing } = await db.from('plan_orders').select('id,plan_id,email,status,checkout_url').eq('client_request_id', input.data.client_request_id).maybeSingle();
      if (existing && existing.plan_id === plan.id && existing.email === input.data.email && existing.status === 'pending' && existing.checkout_url) return json({ payment_url: existing.checkout_url, order_id: existing.id, order_access_token: orderAccessToken(existing.id), reused: true }, 200);
      return errorJson('Cette tentative existe déjà. Attendez quelques instants avant de réessayer afin d’éviter un paiement en double.', 409);
    }
    return errorJson('La commande ne peut pas être créée actuellement.', 503);
  }

  try {
    const returnUrl = new URL('/page/plans.html', siteBaseUrl());
    returnUrl.searchParams.set('order_id', order.id);
    const response = await saspayRequest('/checkout-sessions/', {
      method: 'POST',
      body: JSON.stringify({
        amount: String(order.amount),
        currency: order.currency,
        country: input.data.country === 'CARD' ? 'XX' : input.data.country,
        customer_email: input.data.email,
        customer_name: `${input.data.first_name} ${input.data.last_name}`.trim(),
        customer_phone: input.data.phone || undefined,
        description: `Plan de construction — ${cleanText(plan.name, 130)}`,
        return_url: returnUrl.toString(),
        metadata: { order_id: order.id, plan_id: plan.id },
      }),
    });
    const data = providerData(response);
    const sessionId = cleanText(data?.id || '', 200);
    const paymentUrl = cleanText(data?.checkout_url || '', 1000);
    const payment = new URL(paymentUrl);
    if (!sessionId || payment.protocol !== 'https:' || !payment.hostname.endsWith('.saspay.me')) {
      throw new Error('SasPay checkout response was invalid.');
    }
    const { error: updateError } = await db.from('plan_orders')
      .update({ saspay_session_id: sessionId, checkout_url: paymentUrl })
      .eq('id', order.id);
    if (updateError) throw new Error('Could not persist payment session.');
    return json({ payment_url: paymentUrl, order_id: order.id, order_access_token: orderAccessToken(order.id) }, 201);
  } catch {
    await db.from('plan_orders').update({ status: 'failed' }).eq('id', order.id).eq('status', 'pending');
    return errorJson('Le paiement sécurisé n’a pas pu être initialisé. Aucune confirmation de paiement n’a été reçue.', 502);
  }
}

async function deliverOrderEmail(order: { id: string; email: string; name: string; pdf_path: string | null; delivery_status: string }) {
  const emailConfigured = Boolean(process.env.BREVO_API_KEY || (process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN && process.env.GMAIL_SENDER));
  if (!order.pdf_path || !emailConfigured) return;
  const download = await ensurePlanDownloadLink(order.id);
  if (!download || download.used) return;
  const db = getSupabaseAdmin();
  const { data: claimed } = await db.from('plan_orders')
    .update({ delivery_status: 'sending' })
    .eq('id', order.id).eq('delivery_status', 'pending').eq('status', 'paid')
    .select('id').maybeSingle();
  if (!claimed) return;
  try {
    await sendEmail({
      to: order.email,
      subject: 'Votre plan Laroche Construction est prêt',
      text: `Bonjour ${cleanText(order.name, 160)},\n\nVotre paiement a été confirmé. Ouvrez ce lien personnel, puis cliquez sur « Télécharger le plan » :\n${download.url}\n\nLe lien n’expire pas tant qu’il n’a pas été utilisé. Le premier téléchargement le rendra inutilisable. Si le téléchargement échoue après le clic, contactez Laroche Construction à larocheconstruction19@gmail.com.\n\nMerci pour votre confiance.`,
    });
    await db.from('plan_orders').update({ delivery_status: 'sent' }).eq('id', order.id).eq('delivery_status', 'sending');
  } catch {
    await db.from('plan_orders').update({ delivery_status: 'failed' }).eq('id', order.id).eq('delivery_status', 'sending');
  }
}

async function checkOrderStatus(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get('order_id') || '';
  if (!z.string().uuid().safeParse(orderId).success) return errorJson('Commande introuvable.', 404);
  const suppliedAccessToken = request.headers.get('x-order-access-token') || '';
  let expectedAccessToken: string;
  try { expectedAccessToken = orderAccessToken(orderId); } catch {
    return errorJson('La vérification sécurisée des commandes n’est pas configurée.', 503);
  }
  if (!constantTimeTextEqual(suppliedAccessToken, expectedAccessToken)) return errorJson('Commande introuvable.', 404);
  const limited = await rateLimited(request, 'order-status', 20, 3600, orderId);
  if (limited) return limited;
  const db = getSupabaseAdmin();
  const { data: order, error } = await db.from('plan_orders')
    .select('id,plan_id,name,email,amount,currency,status,saspay_session_id,delivery_status,plan:plans(name,pdf_path)')
    .eq('id', orderId).maybeSingle();
  if (error || !order) return errorJson('Commande introuvable.', 404);

  let currentStatus = order.status;
  if (currentStatus === 'pending' && order.saspay_session_id && process.env.SASPAY_API_KEY) {
    try {
      const response = await saspayRequest(`/checkout-sessions/${encodeURIComponent(order.saspay_session_id)}/status/`);
      const data = providerData(response) || {};
      if (String(data.status).toUpperCase() === 'PAID' && String(data.transaction_status).toUpperCase() === 'SUCCESS') {
        const transactionId = cleanText(data.transaction_id || '', 200);
        if (transactionId) {
          const { data: applied } = await db.rpc('apply_saspay_payment', {
            p_order_id: order.id,
            p_provider_event_id: `checkout-status:${order.saspay_session_id}:SUCCESS`,
            p_transaction_id: transactionId,
            p_amount: Number(order.amount),
            p_currency: order.currency,
            p_status: 'SUCCESS',
            p_payload_hash: createHash('sha256').update(JSON.stringify(data)).digest('hex'),
          });
          if (applied?.accepted) currentStatus = 'paid';
        }
      } else if (['FAILED', 'CANCELLED'].includes(String(data.status).toUpperCase())) {
        const transactionId = cleanText(data.transaction_id || order.saspay_session_id, 200);
        const { data: applied } = await db.rpc('apply_saspay_payment', {
          p_order_id: order.id,
          p_provider_event_id: `checkout-status:${order.saspay_session_id}:${String(data.status).toUpperCase()}`,
          p_transaction_id: transactionId,
          p_amount: Number(order.amount),
          p_currency: order.currency,
          p_status: String(data.status).toUpperCase(),
          p_payload_hash: createHash('sha256').update(JSON.stringify(data)).digest('hex'),
        });
        if (applied?.accepted) currentStatus = String(data.status).toLowerCase();
      }
    } catch {
      // Keep the last durable order status and let a later client retry the server-side verification.
    }
  }

  const plan = Array.isArray(order.plan) ? order.plan[0] : order.plan;
  if (currentStatus === 'paid' && plan?.pdf_path && order.delivery_status === 'pending') {
    await deliverOrderEmail({ ...order, pdf_path: plan.pdf_path, delivery_status: order.delivery_status });
  }
  let downloadUrl: string | null = null;
  let downloadUsed = false;
  if (currentStatus === 'paid' && plan?.pdf_path) {
    const download = await ensurePlanDownloadLink(order.id);
    if (download?.used) downloadUsed = true;
    else if (download) downloadUrl = download.url;
  }
  return json({
    order_id: order.id,
    plan_id: order.plan_id,
    status: currentStatus,
    amount: order.amount,
    currency: order.currency,
    plan_name: plan?.name || '',
    delivery_status: order.delivery_status,
    download_url: downloadUrl,
    download_used: downloadUsed,
  }, 200);
}

async function downloadPlanOrder(request: NextRequest) {
  const body = await readJsonLimited(request, 4_000);
  if (!body.ok) return errorJson(body.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Requête JSON invalide.', body.reason === 'too_large' ? 413 : 400);
  const parsed = planDownloadSchema.safeParse(body.data);
  if (!parsed.success) return errorJson('Lien de téléchargement invalide.', 400);
  const { order_id: orderId, token } = parsed.data;
  const limited = await rateLimited(request, 'plan-download-once', 5, 3600, orderId);
  if (limited) return limited;

  const db = getSupabaseAdmin();
  const tokenHash = sha256Token(token);
  const { data: order, error: orderError } = await db.from('plan_orders')
    .select('id,plan_id,status,download_token_hash,downloaded_at')
    .eq('id', orderId).maybeSingle();
  if (orderError) return errorJson('Le téléchargement est temporairement indisponible.', 503);
  if (!order || order.status !== 'paid' || !tokenMatchesHash(token, order.download_token_hash)) {
    return errorJson('Ce lien est invalide ou ne correspond pas à un paiement confirmé.', 404);
  }
  if (order.downloaded_at) return errorJson('Ce lien de téléchargement a déjà été utilisé.', 410);

  const { data: claim, error: claimError } = await db.rpc('claim_plan_download', {
    p_order_id: orderId,
    p_token_hash: tokenHash,
  });
  if (claimError) return errorJson('La réservation du téléchargement est temporairement indisponible.', 503);
  if (!claim?.accepted) {
    return errorJson(claim?.reason === 'file_unavailable' ? 'Le fichier du plan n’est pas disponible.' : 'Ce lien de téléchargement a déjà été utilisé ou n’est plus valide.', claim?.reason === 'file_unavailable' ? 503 : 410);
  }

  const claimedAt = String(claim.claimed_at || '');
  const pdfPath = String(claim.pdf_path || '');
  const { data: file, error: fileError } = await db.storage.from('plans-private').download(pdfPath);
  if (fileError || !file || !claimedAt) {
    if (claimedAt) await db.rpc('release_plan_download', { p_order_id: orderId, p_token_hash: tokenHash, p_claimed_at: claimedAt });
    return errorJson('Le fichier n’a pas pu être transmis. Le lien reste disponible; réessayez plus tard.', 503);
  }

  // Suivi des téléchargements pour le tableau de bord admin (non bloquant).
  await db.from('plan_download_events').insert({ order_id: orderId, plan_id: order.plan_id || null }).then(() => undefined, () => undefined);

  return new Response(file, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Laroche-plan-${orderId}.pdf"`,
      'Cache-Control': 'private, no-store, no-cache, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

function validSaspayWebhook(rawBody: string, signature: string, timestamp: string, secret: string) {
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  const provided = Buffer.from(signature, 'hex');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function handleSaspayWebhook(request: NextRequest) {
  const signature = request.headers.get('x-webhook-signature') || '';
  const timestamp = request.headers.get('x-webhook-timestamp') || '';
  const eventHeader = request.headers.get('x-webhook-event') || '';
  const raw = await readRawLimited(request, 32_000);
  if (!raw.ok) return errorJson(raw.reason === 'too_large' ? 'Requête trop volumineuse.' : 'Corps du webhook invalide.', raw.reason === 'too_large' ? 413 : 400);
  const rawBody = raw.body;
  // Sondes de vérification d'URL sans aucune donnée (corps vide, texte "ping",
  // JSON sans événement) : SasPay peut les utiliser pour tester l'endpoint.
  // Elles ne traitent rien, donc on répond 200. Toute charge utile portant un
  // événement transactionnel reste soumise à la signature ci-dessous.
  const hasSignatureHeaders = Boolean(signature || timestamp);
  const bodyIsEmptyOrPing = rawBody.trim() === '' || rawBody.trim().toLowerCase() === 'ping';
  if (bodyIsEmptyOrPing && !hasSignatureHeaders) {
    return json({ received: true, test: true }, 200);
  }
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(rawBody) as Record<string, unknown>; } catch { return errorJson('Payload JSON invalide.', 400); }
  const eventType = String(payload.event || '');
  const hasEventField = eventType !== '' || 'type' in payload || 'event_type' in payload;
  if (eventType === 'webhook.test' || eventHeader === 'webhook.test') {
    // SasPay envoie cet événement pour valider l'URL à la création du webhook.
    // Il est SIGNÉ avec le secret fraîchement généré à la création — que notre
    // serveur ne connaît pas encore (il sera ensuite copié dans Vercel).
    // Exiger la signature à ce stade renverrait 503/401 et SasPay déclarerait
    // l'endpoint incorrect : c'est le piège du premier branchement.
    // L'événement de test ne traite aucune donnée et ne valide aucune commande,
    // donc on répond 200 sans exiger la signature. Tous les autres événements,
    // transactionnels ou non, restent soumis à la vérification ci-dessous.
    return json({ received: true, test: true }, 200);
  }
  if (!hasEventField && !hasSignatureHeaders) {
    // JSON de vérification sans événement ni signature (ex. {"ping":true}) :
    // accusé de réception sans traitement.
    return json({ received: true, test: true }, 200);
  }
  if (!hasSignatureHeaders && (String(payload.type || '') === 'webhook.test' || String(payload.event_type || '') === 'webhook.test')) {
    // Forme alternative de l'événement de test SasPay ({"type":"webhook.test"}).
    return json({ received: true, test: true }, 200);
  }
  const secret = process.env.SASPAY_WEBHOOK_SECRET;
  if (!secret) return errorJson('Webhook non configuré.', 503);
  if (!validSaspayWebhook(rawBody, signature, timestamp, secret)) return errorJson('Signature de webhook invalide.', 401);
  if (eventType !== eventHeader) {
    return errorJson('Événement non accepté.', 400);
  }
  if (eventType === 'webhook.test') {
    // Événement de test signé : accusé de réception après vérification.
    return json({ received: true, test: true }, 200);
  }
  if (!eventType || !['transaction.success', 'transaction.failed', 'transaction.cancelled'].includes(eventType)) {
    // Événements signés mais non transactionnels (settlement.*, wallet_transfer.*) :
    // accusé de réception 200 pour éviter des retries inutiles, aucun traitement.
    return json({ received: true, matched: false }, 200);
  }
  const data = payload.data as Record<string, unknown> | undefined;
  const metadata = data?.metadata as Record<string, unknown> | undefined;
  const orderId = String(metadata?.order_id || '');
  if (!data || !z.string().uuid().safeParse(orderId).success) {
    // The customer-return route independently verifies the stored checkout session with SasPay.
    return json({ received: true, matched: false }, 200);
  }
  const db = getSupabaseAdmin();
  const { data: order, error } = await db.from('plan_orders')
    .select('id,amount,currency,status,saspay_session_id')
    .eq('id', orderId).maybeSingle();
  if (error || !order || !['XAF', 'XOF'].includes(order.currency)) return json({ received: true, matched: false }, 200);

  const providerTransactionId = cleanText(data.id || '', 200);
  const providerStatus = payload.event === 'transaction.success' ? 'SUCCESS' : payload.event === 'transaction.cancelled' ? 'CANCELLED' : 'FAILED';
  if (!providerTransactionId) return errorJson('Identifiant de transaction invalide.', 400);
  try {
    const verifiedResponse = await saspayRequest(`/payments/${encodeURIComponent(providerTransactionId)}/verify/`);
    const verified = providerData(verifiedResponse) || {};
    const status = String(verified.status || '').toUpperCase();
    const amount = Number(verified.requested_amount ?? verified.amount);
    const currency = String(verified.currency || '').toUpperCase();
    // Mobile money : montant et devise doivent correspondre exactement à la
    // commande. Carte bancaire : SasPay convertit automatiquement en USD
    // (réseau global "card") — on exige alors le statut vérifié concordant et
    // un montant positif, la conversion plateforme faisant foi.
    const isCardUsd = currency === 'USD';
    const isFcfaPair = ['XAF', 'XOF'].includes(currency) && ['XAF', 'XOF'].includes(order.currency);
    const amountMatches = isCardUsd
      ? Number.isFinite(amount) && amount > 0
      : isFcfaPair && Number.isSafeInteger(Math.round(amount)) && Math.round(amount) === Number(order.amount);
    if (status !== providerStatus || !amountMatches || (!isCardUsd && !isFcfaPair)) {
      return errorJson('La vérification distante ne correspond pas à la commande.', 409);
    }
    const eventType = String(payload.event);
    const payloadHash = createHash('sha256').update(rawBody).digest('hex');
    const { data: applied, error: applyError } = await db.rpc('apply_saspay_payment', {
      p_order_id: order.id,
      p_provider_event_id: eventType,
      p_transaction_id: providerTransactionId,
      p_amount: Number(order.amount),
      p_currency: order.currency,
      p_status: providerStatus,
      p_payload_hash: payloadHash,
    });
    if (applyError || !applied?.accepted) return errorJson('La commande ne peut pas être actualisée.', 503);
    if (providerStatus === 'SUCCESS') {
      const { data: paidOrder } = await db.from('plan_orders')
        .select('id,name,email,delivery_status,plan:plans(pdf_path)')
        .eq('id', order.id).maybeSingle();
      const plan = Array.isArray(paidOrder?.plan) ? paidOrder?.plan[0] : paidOrder?.plan;
      if (paidOrder && plan?.pdf_path && paidOrder.delivery_status === 'pending') {
        await deliverOrderEmail({ ...paidOrder, pdf_path: plan.pdf_path, delivery_status: paidOrder.delivery_status });
      }
    }
    return json({ received: true, matched: true, status: applied.status }, 200);
  } catch {
    return errorJson('Vérification du paiement momentanément indisponible.', 503);
  }
}

export async function handlePublicPost(request: NextRequest, segments: string[]) {
  if (segments[0] === 'newsletter' && segments[1] === 'subscribe') return subscribeNewsletter(request);
  if (segments[0] === 'newsletter' && segments[1] === 'unsubscribe') return unsubscribeNewsletter(request);
  if (segments[0] === 'project-leads' && segments.length === 1) return submitProjectLead(request);
  if (segments[0] === 'plan-orders' && segments[1] === 'download' && segments.length === 2) return downloadPlanOrder(request);
  if (segments[0] === 'plan-orders' && segments.length === 1) return createPlanOrder(request);
  if (segments[0] === 'webhooks' && segments[1] === 'saspay') return handleSaspayWebhook(request);
  return errorJson('Route introuvable.', 404);
}
