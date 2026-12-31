import { google } from 'googleapis';
import { randomUUID } from 'node:crypto';

export async function sendTelegramMessage(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { configured: false, sent: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => null) as { ok?: boolean; parameters?: { retry_after?: number } } | null;
    if (response.ok && result?.ok === true) return { configured: true, sent: true };
    const retryAfter = Number(result?.parameters?.retry_after);
    if (response.status === 429 && attempt === 0 && Number.isFinite(retryAfter) && retryAfter >= 0 && retryAfter <= 2) {
      await new Promise((resolve) => setTimeout(resolve, Math.ceil(retryAfter * 1000)));
      continue;
    }
    const error = new Error('Telegram notification was not accepted.');
    Object.assign(error, { status: response.status, retryAfter });
    throw error;
  }
  return { configured: true, sent: false };
}

function encodeHeader(value: string) {
  const safe = value.replace(/[\r\n]/g, ' ').trim();
  return `=?UTF-8?B?${Buffer.from(safe, 'utf8').toString('base64')}?=`;
}

function base64Lines(value: string) {
  return Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') || '';
}

export function escapeEmailHtml(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return value.replace(/[&<>"']/g, (char) => entities[char] || char);
}

export type EmailOptions = { to: string; subject: string; text: string; html?: string; replyTo?: string };

function emailSender() {
  return {
    name: (process.env.BREVO_SENDER_NAME || 'Laroche Construction').replace(/[\r\n]/g, '').trim(),
    email: (process.env.BREVO_SENDER_EMAIL || process.env.GMAIL_SENDER || '').replace(/[\r\n]/g, '').trim(),
  };
}

export async function sendBrevo(options: EmailOptions) {
  const apiKey = process.env.BREVO_API_KEY;
  const sender = emailSender();
  if (!apiKey || !sender.email) return { configured: false, sent: false };
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender,
      to: [{ email: options.to.replace(/[\r\n]/g, '').trim() }],
      subject: options.subject.replace(/[\r\n]/g, ' ').trim(),
      textContent: options.text,
      ...(options.html ? { htmlContent: options.html } : {}),
      ...(options.replyTo ? { replyTo: { email: options.replyTo.replace(/[\r\n]/g, '').trim() } } : {}),
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { message?: string; code?: string } | null;
    const error = new Error(detail?.message || 'Brevo a refusé l’envoi du message.');
    Object.assign(error, { status: response.status, code: detail?.code });
    throw error;
  }
  return { configured: true, sent: true };
}

export async function sendGmail(options: EmailOptions) {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN || !GMAIL_SENDER) {
    return { configured: false, sent: false };
  }
  const auth = new google.auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
  const gmail = google.gmail({ version: 'v1', auth });
  const headers = [
    `From: ${encodeHeader('Laroche Construction')} <${GMAIL_SENDER.replace(/[\r\n]/g, '')}>`,
    `To: ${options.to.replace(/[\r\n]/g, '')}`,
    `Subject: ${encodeHeader(options.subject)}`,
    'MIME-Version: 1.0',
  ];
  if (options.replyTo) headers.push(`Reply-To: ${options.replyTo.replace(/[\r\n]/g, '')}`);
  let body: string;
  if (options.html) {
    const boundary = `laroche_${randomUUID().replace(/-/g, '')}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(options.text),
      `--${boundary}`,
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(options.html),
      `--${boundary}--`,
      '',
    ].join('\r\n');
  } else {
    headers.push(
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
    );
    body = base64Lines(options.text);
  }
  const raw = Buffer.from(`${headers.join('\r\n')}\r\n\r\n${body}`, 'utf8').toString('base64url');
  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
  return { configured: true, sent: true };
}

export async function sendEmail(options: EmailOptions) {
  return process.env.BREVO_API_KEY ? sendBrevo(options) : sendGmail(options);
}

export function gmailErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || 'Erreur Gmail inconnue.');
  return message.replace(/\s+/g, ' ').trim().slice(0, 500);
}

// Erreur définitive côté destinataire (adresse rejetée) : l'abonné est marqué
// « invalid » et la file ne réessaiera plus cette adresse pour cette campagne.
export function isPermanentGmailError(error: unknown) {
  const message = gmailErrorMessage(error);
  return /invalid_grant|invalid recipient|recipient.*invalid|invalid.*address|550|551|553|554|user unknown|no such user|mailbox.*not found/i.test(message);
}

export function isGmailTokenError(error: unknown) {
  return /invalid_grant|Token has been expired or revoked|invalid_token/i.test(gmailErrorMessage(error));
}

export type ServiceCheck = { configured: boolean; active: boolean; detail: string };

export async function checkGmailConfiguration(): Promise<ServiceCheck> {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN || !GMAIL_SENDER) {
    return { configured: false, active: false, detail: 'Variables Gmail manquantes côté serveur.' };
  }
  try {
    const auth = new google.auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET);
    auth.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
    const token = await auth.getAccessToken();
    if (!token?.token) throw new Error('Aucun jeton d’accès Gmail obtenu.');
    return { configured: true, active: true, detail: 'Jeton Gmail valide, l’envoi est possible.' };
  } catch (error) {
    if (isGmailTokenError(error)) {
      return {
        configured: true,
        active: false,
        detail: 'Jeton Gmail expiré ou révoqué : régénérez le refresh token dans Google Cloud Console (les applications OAuth en mode « Testing » expirent après 7 jours).',
      };
    }
    return { configured: true, active: false, detail: 'Gmail ne répond pas ou refuse le jeton. Vérifiez la configuration serveur.' };
  }
}

export async function checkEmailConfiguration(): Promise<ServiceCheck> {
  const apiKey = process.env.BREVO_API_KEY;
  const sender = emailSender();
  if (apiKey) {
    if (!sender.email) return { configured: false, active: false, detail: 'Adresse expéditeur Brevo manquante côté serveur.' };
    try {
      const response = await fetch('https://api.brevo.com/v3/account', {
        headers: { accept: 'application/json', 'api-key': apiKey },
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });
      if (response.ok) return { configured: true, active: true, detail: 'API Brevo joignable, l’envoi est possible.' };
      return { configured: true, active: false, detail: `Brevo a refusé la vérification (HTTP ${response.status}).` };
    } catch {
      return { configured: true, active: false, detail: 'Brevo est injoignable depuis le serveur.' };
    }
  }
  return checkGmailConfiguration();
}

export async function checkTelegramConfiguration(): Promise<ServiceCheck> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { configured: false, active: false, detail: 'Variables Telegram manquantes côté serveur.' };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => null) as { ok?: boolean } | null;
    if (response.ok && result?.ok === true) {
      return { configured: true, active: true, detail: 'Bot Telegram joignable.' };
    }
    return { configured: true, active: false, detail: `Telegram a refusé l’appel de vérification (HTTP ${response.status}).` };
  } catch {
    return { configured: true, active: false, detail: 'Telegram injoignable depuis le serveur.' };
  }
}

export async function checkSaspayConfiguration(): Promise<ServiceCheck> {
  if (!process.env.SASPAY_API_KEY) {
    return { configured: false, active: false, detail: 'Clé API SasPay manquante côté serveur.' };
  }
  try {
    await saspayRequest(`/checkout-sessions/${randomUUID()}/status/`);
    return { configured: true, active: true, detail: 'SasPay répond normalement.' };
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    // 404/400/422 sur une session fictive = l'API est joignable et la clé acceptée.
    if (status === 404 || status === 400 || status === 422) {
      return { configured: true, active: true, detail: 'SasPay répond (session de test introuvable, comportement normal).' };
    }
    if (status === 401 || status === 403) {
      return { configured: true, active: false, detail: 'Clé API SasPay refusée par l’API.' };
    }
    return { configured: true, active: false, detail: 'SasPay injoignable ou en erreur côté serveur.' };
  }
}

function saspayBaseUrl() {
  const configured = process.env.SASPAY_API_BASE_URL || 'https://sandbox-api.saspay.me/api/v1';
  const url = new URL(configured);
  if (url.protocol !== 'https:' || !['sandbox-api.saspay.me', 'api.saspay.me'].includes(url.hostname)) {
    throw new Error('SasPay API base URL is not an approved HTTPS endpoint.');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export async function saspayRequest(path: string, init: RequestInit = {}) {
  const key = process.env.SASPAY_API_KEY;
  if (!key) throw new Error('SasPay server configuration is missing.');
  const response = await fetch(`${saspayBaseUrl()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers },
    cache: 'no-store',
    signal: init.signal || AbortSignal.timeout(12_000),
  });
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok) {
    const error = new Error('SasPay request was not accepted.');
    Object.assign(error, { status: response.status });
    throw error;
  }
  return body;
}

export function providerData(body: Record<string, unknown> | null) {
  const data = body?.data;
  return (data && typeof data === 'object' ? data : body) as Record<string, unknown> | null;
}
