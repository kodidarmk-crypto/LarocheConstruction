const indexNowEndpoint = 'https://api.indexnow.org/indexnow';

function getProductionOrigin(): URL | null {
  if (process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV !== 'production') return null;
  const configured = process.env.SITE_URL?.trim();
  if (!configured) return null;

  try {
    const url = new URL(configured);
    const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
    if (url.protocol !== 'https:' || localHosts.has(url.hostname) || url.pathname !== '/' || url.search || url.hash) return null;
    return new URL(url.origin);
  } catch {
    return null;
  }
}

/** Notifie IndexNow qu’une page publique de la production a changé. */
export async function notifyIndexNow(paths: string[]): Promise<void> {
  const key = process.env.INDEXNOW_API_KEY?.trim();
  const origin = getProductionOrigin();
  if (!key || !/^[a-f0-9]{8,128}$/i.test(key) || !origin) return;

  const urls = [...new Set(paths)]
    .filter((path) => path.startsWith('/') && !path.startsWith('/api/') && !path.includes('?') && !path.includes('#'))
    .map((path) => new URL(path, origin).toString());
  if (!urls.length) return;

  try {
    const response = await fetch(indexNowEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: origin.host,
        key,
        keyLocation: new URL(`/${key}.txt`, origin).toString(),
        urlList: urls,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.warn(`IndexNow a renvoyé le statut HTTP ${response.status}.`);
  } catch {
    console.warn('La notification IndexNow n’a pas abouti.');
  }
}
