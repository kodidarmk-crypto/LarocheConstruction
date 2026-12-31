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
    'SASPAY_API_KEY', 'SASPAY_WEBHOOK_SECRET', 'PLAN_DOWNLOAD_SECRET',
    'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'BREVO_API_KEY', 'GMAIL_CLIENT_ID',
    'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GOOGLE_SITE_VERIFICATION',
    'BING_SITE_VERIFICATION', 'INDEXNOW_API_KEY',
  ]) {
    assert.match(env, new RegExp(`^${key}=$`, 'm'), `${key} doit rester vide dans .env.example`);
  }
  assert.match(env, /^BREVO_SENDER_EMAIL=larocheconstruction19@gmail\.com$/m);
  assert.match(env, /^BREVO_SENDER_NAME=Laroche Construction$/m);
});

test('le contenu des plans issu de Supabase est échappé avant rendu HTML', async () => {
  const [plans, navigation] = await Promise.all([
    source('JS/plans.js'),
    source('JS/site-navigation.js'),
  ]);
  assert.match(plans, /const escapeHtml = \(value = ''\) => String\(value\)\.replace/);
  assert.match(plans, /data-plan-name="\$\{escapeHtml\(plan\.name\)\}"/);
  assert.match(plans, /<h2 class="plan-card-title">\$\{escapeHtml\(plan\.name\)\}<\/h2>/);
  assert.match(plans, /src="\$\{escapeHtml\(cover\)\}"/);
  assert.match(navigation, /url\.protocol === 'https:'/);
  assert.match(navigation, /escapeHtml\(safeSocialHref\(socialSettings\[network\], socialDefaults\[network\]\)\)/);
});

test('les mutations publiques exigent une origine same-origin sauf webhook signé', async () => {
  const route = await source('app/api/[...segments]/route.ts');
  assert.match(route, /method !== 'GET' && !isSaspayWebhook && !sameOrigin\(request\)/);
  assert.match(route, /segments\[0\] === 'webhooks' && segments\[1\] === 'saspay'/);
  assert.match(route, /segments\[segments\.length - 1\] === ''/);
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

test("le webhook SasPay accepte l'événement de test webhook.test après vérification de signature", async () => {
  const handlers = await source('lib/server/public-handlers.ts');
  assert.match(handlers, /eventType === 'webhook\.test'/);
  assert.match(handlers, /return json\(\{ received: true, test: true \}, 200\)/);
  assert.match(handlers, /Événements signés mais non transactionnels/);
  assert.match(handlers, /Sondes de vérification d'URL sans aucune donnée/);
  assert.match(handlers, /if \(!validSaspayWebhook\(rawBody, signature, timestamp, secret\)\) return errorJson\('Signature de webhook invalide\.', 401\)/);
});

test("l'URL webhook avec slash final est réécrite sans redirection 308 par Vercel", async () => {
  const vercel = JSON.parse(await source('vercel.json'));
  assert.ok(vercel.rewrites.some((r) => r.source === '/api/webhooks/saspay/' && r.destination === '/api/webhooks/saspay'));
});

test('les pays ouverts SasPay et la carte bancaire sont proposés au checkout et validés côté serveur', async () => {
  const [page, script, handlers] = await Promise.all([
    source('page/plans.html'),
    source('JS/plans.js'),
    source('lib/server/public-handlers.ts'),
  ]);
  for (const code of ['CM', 'BJ', 'BF', 'CI', 'ML', 'NE', 'SN', 'TG', 'CARD']) {
    assert.match(page, new RegExp(`value="${code}"`));
    assert.match(handlers, new RegExp(`${code}: \\{ currency:`));
  }
  assert.match(page, /Carte bancaire internationale/);
  assert.match(script, /country: document\.querySelector\('#order-country'\)/);
  assert.match(script, /const PAYMENT_METHODS = \{/);
  assert.match(script, /renderPaymentMethods\(\)/);
  assert.match(script, /syncPaymentMethodDetail\(\)/);
  assert.match(script, /payment_method: selectedPaymentMethod\(\)/);
  assert.match(script, /code: 'orange_cm'/);
  assert.match(script, /code: 'mtn_cm'/);
  assert.match(script, /code: 'card'/);
  assert.match(page, /id="order-method-list"/);
  assert.match(page, /id="order-phone-field"/);
  assert.match(page, /id="order-card-note"/);
  assert.match(handlers, /country: z\.enum\(\['CM', 'BJ', 'BF', 'CI', 'ML', 'NE', 'SN', 'TG', 'CARD'\]\)\.default\('CM'\)/);
  assert.match(handlers, /country: input\.data\.country === 'CARD' \? 'XX' : input\.data\.country/);
  assert.match(handlers, /const isCardUsd = currency === 'USD'/);
  assert.match(handlers, /\['XAF', 'XOF'\]\.includes\(order\.currency\)/);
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

test('la désinscription exige le jeton personnel et la politique donne accès aux instructions', async () => {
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
  assert.match(script, /if \(!token\)[\s\S]*?form\.hidden = true/);
  assert.match(script, /token,\s*\}/);
  assert.match(handlers, /email: emailSchema,[\s\S]*?confirmed: z\.literal\(true\),\s*token: z\.string\(\)\.regex/);
  assert.match(handlers, /status: 'unsubscribed', unsubscribe_token_hash: null/);
  assert.match(handlers, /eq\('unsubscribe_token_hash', tokenHash\)/);
  assert.match(handlers, /Lien de désinscription invalide ou déjà utilisé/);
  assert.match(handlers, /segments\[0\] === 'newsletter' && segments\[1\] === 'unsubscribe'/);
  assert.match(handlers, /Cliquez ici pour vous désinscrire de la newsletter Laroche Construction/);
  assert.match(page, /lien personnel reçu/);
  assert.match(privacy, /href="newsletter-unsubscribe\.html"/);
});

test('les aperçus PDF restent privés et le formulaire de prix initie le checkout serveur', async () => {
  const [handler, page, published, plansScript] = await Promise.all([
    source('lib/server/public-handlers.ts'),
    source('page/plans.html'),
    source('public/page/plans.html'),
    source('JS/plans.js'),
  ]);
  assert.match(handler, /segments\[3\] === 'preview'/);
  assert.match(handler, /eq\('status', 'published'\)/);
  assert.match(handler, /createSignedUrl\(plan\.pdf_path, 300\)/);
  assert.match(handler, /return json\(\{ preview_url: link\.signedUrl \}\)/);
  assert.match(plansScript, /api\/public\/plans\/\$\{encodeURIComponent\(button\.dataset\.planId\)\}\/preview/);
  assert.match(plansScript, /api\/plan-orders/);
  assert.match(page, /class="plan-order-brand"/);
  assert.match(page, /Images\/Screenshot_20260904_142806_Drive\.jpg/);
  assert.match(page, /id="plan-submit-btn"/);
  assert.equal(page, published);
});

test('les numéros de téléphone sont validés sur le serveur et les formulaires', async () => {
  const [handler, projectPage, plansPage] = await Promise.all([
    source('lib/server/public-handlers.ts'),
    source('page/project.html'),
    source('page/plans.html'),
  ]);
  assert.match(handler, /const phoneSchema = z\.string\(\)\.trim\(\)\.min\(7\)\.max\(24\)\.regex/);
  assert.match(handler, /digits >= 7 && digits <= 15/);
  for (const page of [projectPage, plansPage]) {
    assert.match(page, /pattern="\(\?=\(\?:\\D\*\\d\)\{7,15\}\\D\*\$\)\\\+\?\[0-9\\s\\\(\\\)\\\.\\-\]\{7,24\}"/);
    assert.match(page, /title="Saisissez 7 à 15 chiffres/);
  }
});

test('les statistiques indisponibles ne sont pas affichées à zéro', async () => {
  const [handler, script] = await Promise.all([
    source('lib/server/public-handlers.ts'),
    source('JS/script.js'),
  ]);
  assert.match(handler, /if \(!data\) return errorJson\('Les chiffres du site ne sont pas encore configurés\.'/);
  assert.match(script, /value: null/);
  assert.match(script, /: '—'/);
  assert.match(script, /catch\(error => console\.warn\('Chiffres du site indisponibles/);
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

test('la route admin utilise son chemin canonique non indexable sans alias /admin', async () => {
  const [config, vercel, pagesRaw, manifestRaw] = await Promise.all([
    source('next.config.ts'),
    source('vercel.json'),
    source('lib/seo-pages.json'),
    source('public/manus-routes.json'),
  ]);
  const pages = JSON.parse(pagesRaw);
  const manifest = JSON.parse(manifestRaw);
  assert.match(config, /path: '\/688760026', file: '\/page\/admin\.html'/);
  assert.equal(pages.find((page) => page.file === 'page/admin.html').path, '/688760026');
  assert.ok(manifest.routes.some((route) => route.path === '/688760026'));
  assert.ok(!manifest.routes.some((route) => route.path === '/admin'));
  assert.doesNotMatch(config, /source: '\/admin'/);
  assert.match(vercel, /"source": "\/688760026",\s+"destination": "\/page\/admin\.html"/);
  assert.doesNotMatch(vercel, /"source": "\/admin",/);
  assert.doesNotMatch(vercel, /"destination": "\/admin"/);
});

test('les vidéos utilisent le flux YouTube public avec un cache court de cinq minutes', async () => {
  const [youtube, handler, browser] = await Promise.all([
    source('lib/server/youtube.ts'),
    source('lib/server/public-handlers.ts'),
    source('JS/realisations.js'),
  ]);
  assert.match(youtube, /feeds\/videos\.xml/);
  assert.match(youtube, /next: \{ revalidate: 300 \}/);
  assert.match(handler, /s-maxage=300, stale-while-revalidate=900/);
  assert.match(browser, /setInterval\(fetchVideos, 60_000\)/);
  assert.match(browser, /let renderedSignature = null/);
  assert.match(browser, /new IntersectionObserver/);
});

test('les filtres du quiz ne construisent pas de sélecteur avec les valeurs de query string', async () => {
  const browser = await source('JS/plans.js');
  assert.match(browser, /\.find\(\(candidate\) => candidate\.dataset\.filterKey === name\)/);
  assert.doesNotMatch(browser, /querySelector\(`select\[data-filter-key="\$\{name\}"\]`\)/);
});

test('les cartes et détails d’actualités ont un fallback robuste pour les images', async () => {
  const [cards, detail, api] = await Promise.all([
    source('JS/news.js'),
    source('JS/news-detail.js'),
    source('lib/server/public-handlers.ts'),
  ]);
  assert.match(api, /image: publicAssetUrl\(item\.image_path, 'site-media'\)/);
  for (const script of [cards, detail]) {
    assert.match(script, /\.find\(\(value\) => typeof value === 'string' && value\.trim\(\)\)/);
    assert.match(script, /trim\(\)\.toLowerCase\(\) !== 'image'/);
    assert.match(script, /Screenshot_20260904_142806_Drive\.jpg/);
  }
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

test('les visites du site sont enregistrées par un beacon discret et protégé', async () => {
  const [publicHandlers, navigation, adminHandlers, adminPage, adminJs] = await Promise.all([
    source('lib/server/public-handlers.ts'),
    source('JS/site-navigation.js'),
    source('lib/server/admin-handlers.ts'),
    source('page/admin.html'),
    source('JS/admin.js'),
  ]);
  assert.match(publicHandlers, /segments\[0\] === 'visit' && segments\.length === 1/);
  assert.match(publicHandlers, /rateLimited\(request, 'site-visit', 120, 3600\)/);
  assert.match(publicHandlers, /createHmac\('sha256', secret\)\.update\(clientAddress\)/);
  assert.match(navigation, /navigator\.sendBeacon/);
  assert.match(adminHandlers, /route === 'visits'/);
  assert.match(adminHandlers, /VISIT_RANGES/);
  assert.match(adminPage, /id="visits-chart"/);
  assert.match(adminPage, /data-visit-range="24h"/);
  assert.match(adminPage, /data-visit-range="1y"/);
  assert.match(adminJs, /loadVisits/);
});

test('la newsletter admin compose, met en file et envoie avec désinscription personnelle', async () => {
  const [adminHandlers, adminPage, adminJs, schema] = await Promise.all([
    source('lib/server/admin-handlers.ts'),
    source('page/admin.html'),
    source('JS/admin.js'),
    source('supabase/schema.sql'),
  ]);
  assert.match(adminHandlers, /route === 'newsletter\/campaigns'/);
  assert.match(adminHandlers, /route === 'newsletter\/process'/);
  assert.match(adminHandlers, /route === 'newsletter\/cleanup'/);
  assert.match(adminHandlers, /route === 'newsletter\/subscribers\/export'/);
  assert.match(adminHandlers, /Se désinscrire de la newsletter/);
  assert.match(adminHandlers, /status: 'invalid'/);
  assert.match(adminHandlers, /isGmailTokenError\(error\)/);
  assert.match(adminPage, /id="newsletter-compose-form"/);
  assert.match(adminPage, /id="panel-subscribers"/);
  assert.match(adminPage, /Voir les abonnés/);
  assert.match(adminJs, /processCampaign/);
  assert.match(adminJs, /newsletter-cleanup/);
  assert.match(schema, /create table if not exists public\.newsletter_campaigns/);
  assert.match(schema, /create table if not exists public\.newsletter_sends/);
  assert.match(schema, /create table if not exists public\.site_visits/);
  assert.match(schema, /create table if not exists public\.plan_download_events/);
});

test('les actualités admin peuvent être modifiées, masquées et supprimées', async () => {
  const [adminHandlers, adminJs, adminPage] = await Promise.all([
    source('lib/server/admin-handlers.ts'),
    source('JS/admin.js'),
    source('page/admin.html'),
  ]);
  assert.match(adminHandlers, /contentType\.includes\('multipart\/form-data'\)/);
  assert.match(adminHandlers, /segments\[0\] === 'news' && segments\.length === 2/);
  assert.match(adminJs, /data-action="edit-news"/);
  assert.match(adminJs, /data-action="delete-news"/);
  assert.match(adminPage, /Poster l’actualité/);
});

test('les services connectés sont vérifiés par de vrais appels API côté serveur', async () => {
  const [adminHandlers, integrations, adminJs] = await Promise.all([
    source('lib/server/admin-handlers.ts'),
    source('lib/server/integrations.ts'),
    source('JS/admin.js'),
  ]);
  assert.match(integrations, /checkGmailConfiguration/);
  assert.match(integrations, /checkEmailConfiguration/);
  assert.match(integrations, /api\.brevo\.com\/v3\/smtp\/email/);
  assert.match(integrations, /checkTelegramConfiguration/);
  assert.match(integrations, /checkSaspayConfiguration/);
  assert.match(integrations, /isGmailTokenError/);
  assert.match(adminHandlers, /checkEmailConfiguration\(\)/);
  assert.match(adminJs, /service-badge/);
  assert.match(adminJs, /'Actif'/);
  assert.match(adminJs, /'Inactif'/);
});

test('les filtres du catalogue de plans sont conditionnels et sans anciens critères', async () => {
  const [options, plans, plansPage, adminHandlers, adminJs] = await Promise.all([
    source('JS/plan-options.js'),
    source('JS/plans.js'),
    source('page/plans.html'),
    source('lib/server/admin-handlers.ts'),
    source('JS/admin.js'),
  ]);
  assert.match(options, /catalogueGroups/);
  assert.match(options, /common: \[\]/);
  assert.match(plansPage, /Réinitialiser les filtres/);
  assert.match(plansPage, /value="free"/);
  assert.match(plansPage, /value="0-25000"/);
  assert.match(plansPage, /value="25001-100000"/);
  assert.match(plansPage, /value="100001-500000"/);
  assert.match(plansPage, /value="500001-plus"/);
  assert.match(plans, /catalogueGroups/);
  assert.match(adminHandlers, /residential: \['bedrooms', 'bathrooms'\]/);
  assert.match(adminHandlers, /commercial: \['activity', 'commercial-levels'\]/);
  assert.match(adminHandlers, /industrial: \['industrial-use', 'industrial-levels'\]/);
  assert.match(adminHandlers, /civil: \['civil-work', 'civil-terrain'\]/);
  assert.match(adminJs, /catalogueGroups\?\.\[type\]/);
});
