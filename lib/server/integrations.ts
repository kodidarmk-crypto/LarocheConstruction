import { google } from 'googleapis';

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

export async function sendGmail(options: { to: string; subject: string; text: string; replyTo?: string }) {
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
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ];
  if (options.replyTo) headers.push(`Reply-To: ${options.replyTo.replace(/[\r\n]/g, '')}`);
  const raw = Buffer.from(`${headers.join('\r\n')}\r\n\r\n${base64Lines(options.text)}`, 'utf8').toString('base64url');
  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
  return { configured: true, sent: true };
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
