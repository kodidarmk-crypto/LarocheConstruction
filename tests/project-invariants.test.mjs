import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const source = (relative) => readFile(path.join(root, relative), 'utf8');

async function filesUnder(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnder(full));
    else result.push(full);
  }
  return result;
}

test('le schéma SQL et la migration cloud de moindre privilège sont présents', async () => {
  const [schema, hardeningMigration] = await Promise.all([
    readFile(path.join(root, 'supabase/schema.sql'), 'utf8'),
    readFile(path.join(root, 'supabase/migrations/20261204222016_harden_api_grants_and_public_functions.sql'), 'utf8'),
  ]);
  assert.match(schema, /create table if not exists public\.admin_users/i);
  assert.match(hardeningMigration, /REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public/);
  assert.match(hardeningMigration, /ALTER FUNCTION public\.is_admin\(\) SET SCHEMA private/);
});

test('les pages et assets servis par Next sont synchronisés avec les sources', async () => {
  for (const rel of ['index.html', 'Images', 'Style', 'JS', 'page']) {
    const source = path.join(root, rel);
    const published = path.join(root, 'public', rel);
    const sourceFiles = rel === 'index.html' ? [source] : await filesUnder(source);
    for (const file of sourceFiles) {
      const relative = path.relative(root, file);
      assert.deepEqual(
        await readFile(file),
        await readFile(path.join(root, 'public', relative)),
        `${relative} diffère de sa copie dans public/`,
      );
    }
  }
});

test('chaque page HTML figure dans le manifeste statique de routes', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'public/manus-routes.json'), 'utf8'));
  const declared = new Set(manifest.routes.map((route) => route.path));
  assert.ok(declared.has('/'));
  for (const file of await filesUnder(path.join(root, 'page'))) {
    if (!file.endsWith('.html')) continue;
    assert.ok(declared.has(`/page/${path.basename(file)}`), `route absente: ${file}`);
  }
});

test('la commande payante est idempotente en base et validée côté serveur', async () => {
  const [schema, handler, browser] = await Promise.all([
    readFile(path.join(root, 'supabase/schema.sql'), 'utf8'),
    readFile(path.join(root, 'lib/server/public-handlers.ts'), 'utf8'),
    readFile(path.join(root, 'JS/plans.js'), 'utf8'),
  ]);
  assert.match(schema, /client_request_id uuid not null unique/);
  assert.match(handler, /client_request_id: z\.string\(\)\.uuid\(\)/);
  assert.match(handler, /select\('id,plan_id,email,status,checkout_url'\)/);
  assert.match(browser, /client_request_id: currentOrderRequestId/);
});

test('les liens de plans payants sont uniques, non expirants avant clic et consommés atomiquement', async () => {
  const [schema, migration, handler, page, downloadScript, manifestRaw] = await Promise.all([
    source('supabase/schema.sql'),
    source('supabase/migrations/20261205003500_one_time_plan_downloads.sql'),
    source('lib/server/public-handlers.ts'),
    source('page/plan-download.html'),
    source('JS/plan-download.js'),
    source('public/manus-routes.json'),
  ]);
  const manifest = JSON.parse(manifestRaw);
  const statusHandler = handler.slice(handler.indexOf('async function checkOrderStatus'), handler.indexOf('async function downloadPlanOrder'));
  assert.match(schema, /download_token_hash text/);
  assert.match(schema, /downloaded_at timestamptz/);
  assert.match(migration, /create or replace function public\.claim_plan_download/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /revoke all on function public\.claim_plan_download/i);
  assert.match(handler, /createHmac\('sha256', planDownloadSecret\(\)\)/);
  assert.match(handler, /rpc\('claim_plan_download'/);
  assert.match(handler, /rpc\('release_plan_download'/);
  assert.match(statusHandler, /x-order-access-token/);
  assert.match(statusHandler, /constantTimeTextEqual/);
  assert.doesNotMatch(statusHandler, /createSignedUrl/);
  assert.match(page, /n’expire pas avant son premier téléchargement/);
  assert.match(downloadScript, /addEventListener\('submit'/);
  assert.match(downloadScript, /fetch\('\/api\/plan-orders\/download'/);
  assert.ok(manifest.routes.some((route) => route.path === '/page/plan-download.html'));
});

test('aucune référence active ni clé de l’ancien processeur n’est conservée dans le code ou le schéma courant', async () => {
  const candidates = await filesUnder(root);
  for (const file of candidates) {
    if (/[/\\](node_modules|\.next|\.git)[/\\]/.test(file)) continue;
    if (path.relative(root, file).split(path.sep).join('/').startsWith('supabase/migrations/')) continue;
    if (/\.(?:jpg|jpeg|png|webp|avif|pdf|zip|woff2?)$/i.test(file)) continue;
    const content = await readFile(file, 'utf8').catch(() => '');
    assert.doesNotMatch(content, /monet\s*bil/i, `ancienne référence dans ${path.relative(root, file)}`);
  }
});

test('les variables secrètes de l’exemple n’ont aucune valeur réelle', async () => {
  const env = await readFile(path.join(root, '.env.example'), 'utf8');
  for (const key of [
    'ADMIN_SESSION_SECRET', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
    'SASPAY_API_KEY', 'SASPAY_WEBHOOK_SECRET', 'PLAN_DOWNLOAD_SECRET', 'YOUTUBE_API_KEY',
    'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'GMAIL_CLIENT_ID',
    'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GOOGLE_SITE_VERIFICATION',
    'BING_SITE_VERIFICATION', 'INDEXNOW_API_KEY',
  ]) {
    assert.match(env, new RegExp(`^${key}=$`, 'm'), `${key} doit rester vide dans .env.example`);
  }
});

test('le contenu des plans issu de Supabase est échappé avant rendu HTML', async () => {
  const [project, navigation] = await Promise.all([
    source('JS/project.js'),
    source('JS/site-navigation.js'),
  ]);
  assert.match(project, /const escapeHtml = \(value = ''\) => String\(value\)\.replace/);
  assert.match(project, /<h3>\$\{escapeHtml\(plan\.name \|\| ''\)\}<\/h3>/);
  assert.match(project, /<p>\$\{escapeHtml\(plan\.description \|\| ''\)\}<\/p>/);
  assert.match(project, /src="\$\{escapeHtml\(normalizeImagePath\(/);
  assert.match(navigation, /url\.protocol === 'https:'/);
  assert.match(navigation, /escapeHtml\(safeSocialHref\(socialSettings\[network\], socialDefaults\[network\]\)\)/);
});

test('les mutations publiques exigent une origine same-origin sauf webhook signé', async () => {
  const route = await source('app/api/[...segments]/route.ts');
  assert.match(route, /method !== 'GET' && !isSaspayWebhook && !sameOrigin\(request\)/);
  assert.match(route, /segments\[0\] === 'webhooks' && segments\[1\] === 'saspay'/);
});

test('les sessions admin et les webhooks imposent des protections serveur', async () => {
  const [security, handlers] = await Promise.all([
    source('lib/server/security.ts'),
    source('lib/server/public-handlers.ts'),
  ]);
  assert.match(security, /httpOnly: true, secure: process\.env\.NODE_ENV === 'production', sameSite: 'lax'/);
  assert.match(handlers, /timingSafeEqual\(provided, expected\)/);
  assert.match(handlers, /Math\.abs\(Math\.floor\(Date\.now\(\) \/ 1000\) - Number\(timestamp\)\) > 300/);
  assert.match(handlers, /transaction\.success', 'transaction\.failed', 'transaction\.cancelled/);
});

test('les tables privées Supabase restent isolées par RLS et ne sont pas lisibles par anon', async () => {
  const schema = await source('supabase/schema.sql');
  for (const table of ['project_leads', 'plan_orders', 'payment_events', 'newsletter_subscribers']) {
    assert.match(schema, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.match(schema, /revoke select on public\.plan_orders, public\.payment_events, public\.project_leads from authenticated/);
  assert.match(schema, /revoke all on public\.admin_users,[\s\S]*?from anon/);
  assert.doesNotMatch(schema, /create policy[^;]+on storage\.objects[^;]+bucket_id = 'plans-private'[^;]+to anon/i);
});

test('la désinscription demande email et confirmation, et la politique y renvoie', async () => {
  const [page, script, handlers, privacy] = await Promise.all([
    source('page/newsletter-unsubscribe.html'),
    source('JS/newsletter-unsubscribe.js'),
    source('lib/server/public-handlers.ts'),
    source('page/politique-confidentialite.html'),
  ]);
  assert.match(page, /name="email" type="email"[^>]*required/);
  assert.match(page, /name="confirmed" type="checkbox" required/);
  assert.match(script, /email: String\(form\.elements\.email\.value/);
  assert.match(script, /confirmed: form\.elements\.confirmed\.checked/);
  assert.match(script, /if \(token\) payload\.token = token/);
  assert.match(handlers, /email: emailSchema,[\s\S]*?confirmed: z\.literal\(true\)/);
  assert.match(handlers, /status: 'unsubscribed', unsubscribe_token_hash: null/);
  assert.match(handlers, /Cette adresse email n’est pas enregistrée dans notre liste d’abonnés à la newsletter/);
  assert.match(handlers, /segments\[0\] === 'newsletter' && segments\[1\] === 'unsubscribe'/);
  assert.match(handlers, /Cliquez ici pour vous désinscrire de la newsletter Laroche Construction/);
  assert.match(privacy, /href="newsletter-unsubscribe\.html"/);
});

test('les abonnements newsletter requièrent un consentement explicite depuis les formulaires', async () => {
  const [handlers, projectForm, plansForm] = await Promise.all([
    source('lib/server/public-handlers.ts'),
    source('JS/project.js'),
    source('JS/plans.js'),
  ]);
  assert.match(handlers, /consent: z\.literal\(true\)/);
  assert.match(handlers, /newsletterSchema\.safeParse\(body\.data\)/);
  assert.match(handlers, /if \(newsletter_consent\)/);
  assert.match(projectForm, /newsletter_consent: newsletterConsent\.checked/);
  assert.match(plansForm, /const newsletterConsent = document\.querySelector\('#plan-newsletter-consent'\)\.checked/);
  assert.match(plansForm, /source: 'plan-order', consent: true/);
});

test('les headers de navigateur réduisent les risques XSS et d’intégration involontaire', async () => {
  const config = await source('next.config.ts');
  assert.match(config, /X-Content-Type-Options/);
  assert.match(config, /Content-Security-Policy/);
  assert.match(config, /object-src 'none'/);
  assert.match(config, /frame-ancestors 'self'/);
  assert.match(config, /poweredByHeader: false/);
});


test('les pages indexables ont des métadonnées distinctes et les parcours privés sont exclus du sitemap', async () => {
  const pages = JSON.parse(await source('lib/seo-pages.json'));
  const indexable = pages.filter((page) => page.indexable);
  assert.equal(pages.length, 21);
  assert.equal(indexable.length, 17);
  assert.equal(new Set(pages.map((page) => page.path)).size, pages.length);
  assert.equal(new Set(indexable.map((page) => page.title)).size, indexable.length);

  for (const page of pages) {
    assert.ok(page.title.length >= 30 && page.title.length <= 60, `longueur title invalide: ${page.path}`);
    assert.ok(page.description.length >= 50 && page.description.length <= 160, `longueur description invalide: ${page.path}`);
    const [html, published] = await Promise.all([source(page.file), source(`public/${page.file}`)]);
    assert.equal(html, published, `${page.file} diffère de public/`);
    assert.ok(html.includes(`<title>${page.title}</title>`), `title absent: ${page.path}`);
    assert.ok(html.includes(`name="description" content="${page.description}"`), `description absente: ${page.path}`);
    if (page.indexable) {
      assert.match(html, /name="robots" content="index,follow/);
      assert.match(html, /<h1\b/i, `H1 absent: ${page.path}`);
    } else {
      assert.match(html, /name="robots" content="noindex/);
    }
  }

  for (const privatePath of ['/page/admin.html', '/page/news-detail.html', '/page/newsletter-unsubscribe.html', '/page/plan-download.html']) {
    assert.ok(!indexable.some((page) => page.path === privatePath), `${privatePath} ne doit pas être dans le sitemap`);
  }
  const [sitemap, robots, generator, indexNow, handlers] = await Promise.all([
    source('app/sitemap.ts'), source('app/robots.ts'), source('scripts/seo-build.mjs'),
    source('lib/server/indexnow.ts'), source('lib/server/admin-handlers.ts'),
  ]);
  assert.match(sitemap, /filter\(\(page\) => page\.indexable\)/);
  assert.match(sitemap, /new URL\(page\.path, origin\)/);
  assert.match(robots, /disallow: \['\/api\/'\]/);
  assert.match(robots, /sitemap: `\$\{origin\}\/sitemap\.xml`/);
  assert.match(generator, /if \(production && !origin\)/);
  assert.match(generator, /google-site-verification/);
  assert.match(generator, /msvalidate\.01/);
  assert.match(indexNow, /api\.indexnow\.org\/indexnow/);
  assert.match(handlers, /await notifyIndexNow\(\['\/page\/news\.html'\]\)/);
  assert.match(handlers, /await notifyIndexNow\(\['\/page\/plans\.html'\]\)/);
});
