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
    'SASPAY_API_KEY', 'SASPAY_WEBHOOK_SECRET', 'YOUTUBE_API_KEY',
    'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'GMAIL_CLIENT_ID',
    'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN',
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

test('les headers de navigateur réduisent les risques XSS et d’intégration involontaire', async () => {
  const config = await source('next.config.ts');
  assert.match(config, /X-Content-Type-Options/);
  assert.match(config, /Content-Security-Policy/);
  assert.match(config, /object-src 'none'/);
  assert.match(config, /frame-ancestors 'self'/);
  assert.match(config, /poweredByHeader: false/);
});
