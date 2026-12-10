import type { MetadataRoute } from 'next';
import pages from '../lib/seo-pages.json';

export const dynamic = 'force-dynamic';

function getPublicOrigin(): string | null {
  const configured = process.env.SITE_URL?.trim();
  if (!configured || process.env.VERCEL_ENV === 'preview') return null;

  try {
    const url = new URL(configured);
    const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
    if (url.protocol !== 'https:' || localHosts.has(url.hostname) || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getPublicOrigin();
  if (!origin) return [];

  return pages
    .filter((page) => page.indexable)
    .map((page) => ({ url: new URL(page.path, origin).toString() }));
}
