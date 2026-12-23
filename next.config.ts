import type { NextConfig } from 'next';

const cleanRoutes = [
  { path: '/services', file: '/page/services.html' },
  { path: '/methode', file: '/page/process.html' },
  { path: '/realisations', file: '/page/realisations.html' },
  { path: '/plans', file: '/page/plans.html' },
  { path: '/contact', file: '/page/contact.html' },
  { path: '/projet', file: '/page/project.html' },
  { path: '/construction-commerciale', file: '/page/construction-commerciale.html' },
  { path: '/construction-industrielle', file: '/page/construction-industrielle.html' },
  { path: '/genie-civil', file: '/page/genie-civil.html' },
  { path: '/gestion-projet', file: '/page/gestion-projet.html' },
  { path: '/renovation', file: '/page/renovation.html' },
  { path: '/construction-residentielle', file: '/page/service.html' },
  { path: '/actualites', file: '/page/news.html' },
  { path: '/actualite', file: '/page/news-detail.html' },
  { path: '/conditions-generales', file: '/page/conditions-generales.html' },
  { path: '/cookies', file: '/page/cookies.html' },
  { path: '/confidentialite', file: '/page/politique-confidentialite.html' },
  { path: '/desinscription', file: '/page/newsletter-unsubscribe.html' },
  { path: '/telechargement-plan', file: '/page/plan-download.html' },
  { path: '/688760026', file: '/page/admin.html' },
] as const;

const legacyRedirects = cleanRoutes.flatMap(({ path, file }) => {
  const fileName = file.slice('/page/'.length);
  const rootHtmlAlias = `${path}.html`;
  return [
    { source: file, destination: path, permanent: true },
    { source: rootHtmlAlias, destination: path, permanent: true },
    { source: `/${fileName}`, destination: path, permanent: true },
  ];
});

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      { source: '/index.html', destination: '/', permanent: true },
      ...legacyRedirects,
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', destination: '/index.html' },
        ...cleanRoutes.map(({ path, file }) => ({ source: path, destination: file })),
      ],
    };
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://*.supabase.co; connect-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
