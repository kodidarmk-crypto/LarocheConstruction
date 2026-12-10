import { readFile, writeFile, readdir, unlink, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = JSON.parse(await readFile(path.join(root, 'lib', 'seo-pages.json'), 'utf8'));
const publicDir = path.join(root, 'public');
const preview = process.env.VERCEL_ENV === 'preview';
const production = process.env.VERCEL_ENV === 'production';

async function loadLocalEnv() {
  const mode = process.env.NODE_ENV || (process.env.VERCEL_ENV === 'production' ? 'production' : 'development');
  for (const name of ['.env', `.env.${mode}`, '.env.local', `.env.${mode}.local`]) {
    let source;
    try { source = await readFile(path.join(root, name), 'utf8'); }
    catch { continue; }
    for (const line of source.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      else value = value.replace(/\s+#.*$/, '').trim();
      process.env[match[1]] = value;
    }
  }
}

function publicOrigin() {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) return null;
  let parsed;
  try { parsed = new URL(raw); }
  catch { throw new Error('SITE_URL doit être une URL complète, par exemple https://votre-domaine.com.'); }
  const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
  if (localHosts.has(parsed.hostname)) return null;
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.username || parsed.password) {
    throw new Error('SITE_URL doit contenir uniquement l’origine HTTPS publique, sans chemin, paramètres ni identifiants.');
  }
  return parsed.origin;
}

const escapeText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (value) => escapeText(value).replace(/"/g, '&quot;');
const removeMetaByAttribute = (html, attribute, value) => {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\s*<meta\\b(?=[^>]*\\b${attribute}\\s*=\\s*["']${escaped}["'])[^>]*>`, 'gi');
  return html.replace(regex, '');
};
const removeLinkByRel = (html, rel) => {
  const escaped = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.replace(new RegExp(`\\s*<link\\b(?=[^>]*\\brel\\s*=\\s*["']${escaped}["'])[^>]*>`, 'gi'), '');
};

function upsertPage(html, page, origin, googleToken, bingToken) {
  html = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeText(page.title)}</title>`);
  if (!/<title\b/i.test(html)) throw new Error(`Balise title introuvable dans ${page.file}`);

  for (const name of ['description', 'robots', 'google-site-verification', 'msvalidate.01']) html = removeMetaByAttribute(html, 'name', name);
  html = removeLinkByRel(html, 'canonical');
  for (const property of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:locale']) {
    html = removeMetaByAttribute(html, 'property', property);
  }
  for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) html = removeMetaByAttribute(html, 'name', name);
  html = html.replace(/\s*<script\b[^>]*data-laroche-seo="organization"[^>]*>[\s\S]*?<\/script>/gi, '');

  const canIndex = page.indexable && !preview;
  const tags = [
    `<meta name="description" content="${escapeAttribute(page.description)}">`,
    `<meta name="robots" content="${canIndex ? 'index,follow,max-image-preview:large' : page.indexable ? 'noindex,nofollow' : page.path === '/page/news-detail.html' ? 'noindex,follow' : 'noindex,nofollow'}">`,
  ];

  if (page.file === 'index.html') {
    if (googleToken) tags.push(`<meta name="google-site-verification" content="${escapeAttribute(googleToken)}">`);
    if (bingToken) tags.push(`<meta name="msvalidate.01" content="${escapeAttribute(bingToken)}">`);
  }

  if (origin && canIndex) {
    const canonical = new URL(page.path, origin).toString();
    const image = new URL('/Images/Screenshot_20260904_142806_Drive.jpg', origin).toString();
    const pageType = page.path === '/page/news.html' ? 'article' : 'website';
    tags.push(`<link rel="canonical" href="${escapeAttribute(canonical)}">`);
    tags.push(`<meta property="og:type" content="${pageType}">`);
    tags.push('<meta property="og:site_name" content="Laroche Construction">');
    tags.push(`<meta property="og:title" content="${escapeAttribute(page.title)}">`);
    tags.push(`<meta property="og:description" content="${escapeAttribute(page.description)}">`);
    tags.push(`<meta property="og:url" content="${escapeAttribute(canonical)}">`);
    tags.push(`<meta property="og:image" content="${escapeAttribute(image)}">`);
    tags.push('<meta property="og:locale" content="fr_FR">');
    tags.push('<meta name="twitter:card" content="summary_large_image">');
    tags.push(`<meta name="twitter:title" content="${escapeAttribute(page.title)}">`);
    tags.push(`<meta name="twitter:description" content="${escapeAttribute(page.description)}">`);
    tags.push(`<meta name="twitter:image" content="${escapeAttribute(image)}">`);
  }

  if (page.path === '/' && origin && canIndex) {
    const organization = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Laroche Construction',
      url: origin,
      logo: new URL('/Images/Screenshot_20260904_142806_Drive.jpg', origin).toString(),
      email: 'larocheconstruction19@gmail.com',
      telephone: '+237656708007',
    };
    tags.push(`<script type="application/ld+json" data-laroche-seo="organization">${JSON.stringify(organization).replace(/</g, '\\u003c')}</script>`);
  }

  if (!/<\/head>/i.test(html)) throw new Error(`Fermeture head introuvable dans ${page.file}`);
  return html.replace(/<\/head>/i, `  ${tags.join('\n  ')}\n</head>`);
}

async function writeIfChanged(file, content) {
  let previous = '';
  try { previous = await readFile(file, 'utf8'); } catch {}
  if (previous !== content) await writeFile(file, content, 'utf8');
}

await loadLocalEnv();
let origin = null;
if (!preview) origin = publicOrigin();
if (production && !origin) {
  throw new Error('SITE_URL doit être défini dans l’environnement Production de Vercel avant le déploiement SEO.');
}

const googleToken = process.env.GOOGLE_SITE_VERIFICATION?.trim() || '';
const bingToken = process.env.BING_SITE_VERIFICATION?.trim() || '';
let changed = 0;
for (const page of pages) {
  const sourceFile = path.resolve(root, page.file);
  const publicFile = path.resolve(publicDir, page.file);
  if (!sourceFile.startsWith(`${root}${path.sep}`) || !publicFile.startsWith(`${publicDir}${path.sep}`)) throw new Error(`Chemin de page invalide: ${page.file}`);
  const original = await readFile(sourceFile, 'utf8');
  const updated = upsertPage(original, page, origin, googleToken, bingToken);
  await writeIfChanged(sourceFile, updated);
  await writeIfChanged(publicFile, updated);
  changed += 1;
}

const key = process.env.INDEXNOW_API_KEY?.trim() || '';
await mkdir(publicDir, { recursive: true });
for (const name of await readdir(publicDir)) {
  if (/^[a-f0-9]{8,128}\.txt$/i.test(name) && (!origin || preview || name.slice(0, -4).toLowerCase() !== key.toLowerCase())) {
    await unlink(path.join(publicDir, name));
  }
}
if (key && origin && !preview) {
  if (!/^[a-f0-9]{8,128}$/i.test(key)) throw new Error('INDEXNOW_API_KEY doit contenir de 8 à 128 caractères hexadécimaux.');
  await writeIfChanged(path.join(publicDir, `${key}.txt`), `${key}\n`);
}

console.log(`SEO préparé pour ${changed} pages${origin ? ` sur ${origin}` : preview ? ' en aperçu non indexable' : ' sans origine publique configurée'}.`);
if (origin && key) console.log('Clé IndexNow publiée à la racine du site.');
else if (!key) console.log('IndexNow reste inactif tant que INDEXNOW_API_KEY n’est pas configurée.');
