import type { MetadataRoute } from 'next';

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

export default function robots(): MetadataRoute.Robots {
  const origin = getPublicOrigin();
  if (!origin) {
    return {
      rules: { userAgent: '*', disallow: '/' },
    };
  }

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/'],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
