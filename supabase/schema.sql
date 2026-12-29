-- Laroche Construction / Supabase schema
-- Execute this script in Supabase SQL Editor with the database owner role.
-- Never place SUPABASE_SERVICE_ROLE_KEY, Saspay API/webhook secrets, or Telegram tokens
-- in the frontend. The server must use the service role only in Vercel Functions.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

create schema if not exists private;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- The PIN is an additional factor for the private admin backend.
-- Only a bcrypt hash is stored; never store the raw PIN.
create table if not exists private.admin_pin_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null check (pin_hash like '$2%'),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  changed_at timestamptz not null default now(),
  last_verified_at timestamptz
);

create table if not exists public.site_stats (
  id boolean primary key default true check (id),
  projects integer not null default 0 check (projects >= 0),
  experience integer not null default 0 check (experience >= 0),
  collaborators integer not null default 0 check (collaborators >= 0),
  cities integer not null default 0 check (cities >= 0),
  clients integer not null default 0 check (clients >= 0),
  project_requests bigint not null default 0 check (project_requests >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.-]{1,80}$'),
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 160),
  type text not null check (type in ('residential', 'commercial', 'industrial', 'civil', 'renovation', 'management')),
  surface text check (surface in ('under-100', '100-200', '200-300', 'over-300')),
  surfaces text[] not null default '{}',
  quiz_criteria jsonb not null default '{}'::jsonb check (jsonb_typeof(quiz_criteria) = 'object'),
  price bigint not null default 0 check (price >= 0),
  description text not null default '' check (char_length(description) <= 4000),
  cover_path text check (cover_path is null or char_length(cover_path) <= 500),
  pdf_path text check (pdf_path is null or char_length(pdf_path) <= 500),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 220),
  category text not null default 'Actualité' check (char_length(category) <= 80),
  summary text not null default '' check (char_length(summary) <= 4000),
  content text not null default '',
  location text check (location is null or char_length(location) <= 180),
  image_path text,
  published_on date,
  status text not null default 'hidden' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  youtube_id text not null unique check (youtube_id ~ '^[A-Za-z0-9_-]{6,20}$'),
  title text not null default '' check (char_length(title) <= 220),
  description text not null default '',
  published_at timestamptz,
  views bigint not null default 0 check (views >= 0),
  status text not null default 'published' check (status in ('published', 'hidden')),
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_links (
  network text primary key check (network in ('facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x')),
  url text not null check (url ~* '^https://'),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  source text not null default 'website' check (source in ('website', 'plan-order', 'project-quiz', 'contact')),
  status text not null default 'active' check (status in ('active', 'unsubscribed')),
  consented_at timestamptz,
  consent_source text,
  consent_version text,
  unsubscribe_token_hash text unique check (unsubscribe_token_hash is null or unsubscribe_token_hash ~ '^[a-f0-9]{64}$'),
  check (status <> 'active' or (consented_at is not null and consent_source is not null and consent_version is not null)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_leads (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 120),
  last_name text not null check (char_length(last_name) between 1 and 120),
  email citext not null,
  phone text not null check (char_length(phone) between 5 and 40),
  budget bigint check (budget is null or budget >= 0),
  estimate_amount bigint check (estimate_amount is null or estimate_amount >= 0),
  quiz jsonb not null default '{}'::jsonb,
  telegram_status text not null default 'pending' check (telegram_status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.plan_orders (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 180),
  email citext not null,
  phone text not null check (char_length(phone) between 5 and 40),
  surface text check (char_length(surface) <= 80),
  requirements text not null default '' check (char_length(requirements) <= 4000),
  client_request_id uuid not null unique,
  checkout_url text check (checkout_url is null or char_length(checkout_url) <= 1000),
  amount bigint not null check (amount >= 0),
  currency text not null default 'XAF' check (currency = 'XAF'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  saspay_session_id text unique,
  saspay_transaction_id text unique,
  paid_at timestamptz,
  delivery_status text not null default 'pending' check (delivery_status in ('pending', 'sending', 'sent', 'failed')),
  download_token_hash text check (download_token_hash is null or download_token_hash ~ '^[a-f0-9]{64}$'),
  downloaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'saspay' check (provider = 'saspay'),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 120),
  order_id uuid references public.plan_orders(id) on delete set null,
  event_type text not null,
  payload_hash text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique (provider_event_id, order_id)
);

create table if not exists public.project_request_receipts (
  request_hash text primary key check (request_hash ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('processing', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists project_request_receipts_expiry_idx
  on public.project_request_receipts (expires_at);

-- Hash-only rolling-window counters for public endpoints and admin login.
create table if not exists private.api_rate_limits (
  bucket text not null check (bucket ~ '^[a-z0-9_-]{1,50}$'),
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (bucket, key_hash)
);
alter table private.api_rate_limits enable row level security;

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = private, pg_catalog
as $$
declare
  v_hits integer;
begin
  if p_bucket !~ '^[a-z0-9_-]{1,50}$'
     or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_limit not between 1 and 1000
     or p_window_seconds not between 1 and 86400 then
    return false;
  end if;

  insert into private.api_rate_limits (bucket, key_hash, window_started_at, hits)
  values (p_bucket, p_key_hash, now(), 1)
  on conflict (bucket, key_hash) do update
    set window_started_at = case
          when private.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then now() else private.api_rate_limits.window_started_at end,
        hits = case
          when private.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then 1 else private.api_rate_limits.hits + 1 end
  returning hits into v_hits;

  return v_hits <= p_limit;
end;
$$;
revoke all on function public.consume_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer) to service_role;

create or replace function public.claim_project_request(p_request_hash text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
begin
  if p_request_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid request hash';
  end if;

  delete from public.project_request_receipts
  where expires_at <= now();

  insert into public.project_request_receipts (request_hash, status, created_at, expires_at)
  values (p_request_hash, 'processing', now(), now() + interval '24 hours')
  on conflict (request_hash) do update
    set status = 'processing',
        created_at = now(),
        expires_at = now() + interval '24 hours'
    where public.project_request_receipts.expires_at <= now()
       or public.project_request_receipts.status = 'failed'
  returning status into v_status;

  if found then
    return jsonb_build_object('claimed', true, 'status', v_status);
  end if;

  select status into v_status
  from public.project_request_receipts
  where request_hash = p_request_hash;

  return jsonb_build_object('claimed', false, 'status', v_status);
end;
$$;

create or replace function public.complete_project_request(p_request_hash text, p_sent boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
begin
  update public.project_request_receipts
  set status = case when p_sent then 'sent' else 'failed' end
  where request_hash = p_request_hash
    and status = 'processing'
  returning status into v_status;

  if not found then
    select status into v_status
    from public.project_request_receipts
    where request_hash = p_request_hash;
    return jsonb_build_object('finalized', false, 'status', v_status);
  end if;

  if p_sent then
    insert into public.site_stats (id, project_requests)
    values (true, 1)
    on conflict (id) do update
      set project_requests = public.site_stats.project_requests + 1;
  end if;

  return jsonb_build_object('finalized', true, 'status', v_status);
end;
$$;

create or replace function public.apply_saspay_payment(
  p_order_id uuid,
  p_provider_event_id text,
  p_transaction_id text,
  p_amount bigint,
  p_currency text,
  p_status text,
  p_payload_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.plan_orders%rowtype;
  v_event_id uuid;
  v_new_status text;
begin
  if p_order_id is null or p_provider_event_id is null or char_length(p_provider_event_id) not between 1 and 120
     or p_transaction_id is null or char_length(p_transaction_id) not between 1 and 200
     or p_payload_hash !~ '^[a-f0-9]{64}$'
     or p_status is null or p_status not in ('SUCCESS', 'FAILED', 'CANCELLED')
     or p_currency is null or p_currency <> 'XAF' or p_amount is null or p_amount <= 0 then
    return jsonb_build_object('accepted', false, 'reason', 'invalid_notification');
  end if;

  select * into v_order
  from public.plan_orders
  where id = p_order_id
  for update;

  if not found or v_order.amount <> p_amount or v_order.currency <> p_currency then
    return jsonb_build_object('accepted', false, 'reason', 'order_mismatch');
  end if;

  insert into public.payment_events (
    provider_event_id, order_id, event_type, payload_hash, processed_at
  )
  values (p_provider_event_id, v_order.id, p_status, p_payload_hash, now())
  on conflict (provider_event_id, order_id) do nothing
  returning id into v_event_id;

  if not found then
    return jsonb_build_object('accepted', true, 'duplicate', true, 'status', v_order.status, 'changed', false);
  end if;

  if v_order.status = 'pending' then
    update public.plan_orders
    set status = case p_status
          when 'SUCCESS' then 'paid'
          when 'CANCELLED' then 'cancelled'
          else 'failed'
        end,
        paid_at = case when p_status = 'SUCCESS' then now() else null end,
        saspay_transaction_id = p_transaction_id
    where id = v_order.id
      and status = 'pending'
    returning status into v_new_status;
  end if;

  return jsonb_build_object(
    'accepted', true,
    'duplicate', false,
    'status', coalesce(v_new_status, v_order.status),
    'changed', v_new_status is not null
  );
end;
$$;

create or replace function public.claim_plan_download(p_order_id uuid, p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.plan_orders%rowtype;
  v_pdf_path text;
  v_claimed_at timestamptz;
begin
  if p_order_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('accepted', false, 'reason', 'invalid_link');
  end if;

  select * into v_order from public.plan_orders where id = p_order_id for update;
  if not found or v_order.status <> 'paid'
     or v_order.download_token_hash is distinct from p_token_hash
     or v_order.downloaded_at is not null then
    return jsonb_build_object('accepted', false, 'reason', 'invalid_or_used_link');
  end if;

  select pdf_path into v_pdf_path from public.plans where id = v_order.plan_id;
  if v_pdf_path is null or char_length(v_pdf_path) = 0 then
    return jsonb_build_object('accepted', false, 'reason', 'file_unavailable');
  end if;

  v_claimed_at := clock_timestamp();
  update public.plan_orders set downloaded_at = v_claimed_at
  where id = v_order.id and downloaded_at is null;
  if not found then
    return jsonb_build_object('accepted', false, 'reason', 'already_used');
  end if;

  return jsonb_build_object('accepted', true, 'pdf_path', v_pdf_path, 'claimed_at', v_claimed_at);
end;
$$;

create or replace function public.release_plan_download(p_order_id uuid, p_token_hash text, p_claimed_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_released boolean := false;
begin
  if p_order_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' or p_claimed_at is null then
    return jsonb_build_object('released', false);
  end if;

  update public.plan_orders set downloaded_at = null
  where id = p_order_id and status = 'paid' and download_token_hash = p_token_hash
    and downloaded_at = p_claimed_at;
  v_released := found;
  return jsonb_build_object('released', v_released);
end;
$$;

create index if not exists plans_public_sort_idx on public.plans (price asc, created_at desc) where status = 'published';
create index if not exists news_public_idx on public.news (published_on desc, created_at desc) where status = 'published';
create index if not exists videos_public_idx on public.videos (published_at desc) where status = 'published';
create index if not exists project_leads_created_idx on public.project_leads (created_at desc);
create index if not exists plan_orders_created_idx on public.plan_orders (created_at desc);

drop trigger if exists plans_updated_at on public.plans;
create trigger plans_updated_at before update on public.plans for each row execute function private.set_updated_at();
drop trigger if exists news_updated_at on public.news;
create trigger news_updated_at before update on public.news for each row execute function private.set_updated_at();
drop trigger if exists videos_updated_at on public.videos;
create trigger videos_updated_at before update on public.videos for each row execute function private.set_updated_at();
drop trigger if exists site_stats_updated_at on public.site_stats;
create trigger site_stats_updated_at before update on public.site_stats for each row execute function private.set_updated_at();
drop trigger if exists site_settings_updated_at on public.site_settings;
create trigger site_settings_updated_at before update on public.site_settings for each row execute function private.set_updated_at();
drop trigger if exists social_links_updated_at on public.social_links;
create trigger social_links_updated_at before update on public.social_links for each row execute function private.set_updated_at();
drop trigger if exists newsletter_updated_at on public.newsletter_subscribers;
create trigger newsletter_updated_at before update on public.newsletter_subscribers for each row execute function private.set_updated_at();
drop trigger if exists plan_orders_updated_at on public.plan_orders;
create trigger plan_orders_updated_at before update on public.plan_orders for each row execute function private.set_updated_at();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function private.verify_admin_pin(
  requested_user_id uuid,
  requested_pin text
)
returns boolean
language plpgsql
security definer
set search_path = private, public, pg_catalog
as $$
declare
  credential private.admin_pin_credentials%rowtype;
  valid_pin boolean;
begin
  if requested_user_id is null
     or requested_pin is null
     or requested_pin !~ '^[0-9]{6}$' then
    return false;
  end if;

  select *
  into credential
  from private.admin_pin_credentials
  where user_id = requested_user_id
  for update;

  if not found or (credential.locked_until is not null and credential.locked_until > now()) then
    return false;
  end if;

  valid_pin := extensions.crypt(requested_pin, credential.pin_hash) = credential.pin_hash;

  if valid_pin then
    update private.admin_pin_credentials
    set failed_attempts = 0, locked_until = null, last_verified_at = now()
    where user_id = requested_user_id;
  else
    update private.admin_pin_credentials
    set failed_attempts = failed_attempts + 1,
        locked_until = case
          when failed_attempts + 1 >= 5 then now() + interval '15 minutes'
          else locked_until
        end
    where user_id = requested_user_id;
  end if;

  return valid_pin;
end;
$$;

create or replace function public.verify_admin_pin_public(
  requested_user_id uuid,
  requested_pin text
)
returns boolean
language sql
security definer
set search_path = private, public, pg_catalog
as $$
  select private.verify_admin_pin(requested_user_id, requested_pin);
$$;

revoke all on function public.verify_admin_pin_public(uuid, text) from public;
grant execute on function public.verify_admin_pin_public(uuid, text) to service_role;

revoke all on function private.verify_admin_pin(uuid, text) from public;
revoke all on function private.verify_admin_pin(uuid, text) from anon, authenticated;

alter table public.admin_users enable row level security;
alter table private.admin_pin_credentials enable row level security;
alter table public.site_stats enable row level security;
alter table public.site_settings enable row level security;
alter table public.plans enable row level security;
alter table public.news enable row level security;
alter table public.videos enable row level security;
alter table public.social_links enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.project_leads enable row level security;
alter table public.plan_orders enable row level security;
alter table public.payment_events enable row level security;
alter table public.project_request_receipts enable row level security;

-- Public clients read only deliberately public projections. PDFs never appear here.
create or replace view public.public_plans
with (security_invoker = true)
as
select id, slug, name, type, surface, surfaces, price, description, cover_path, status, created_at, updated_at, quiz_criteria
from public.plans
where status = 'published';

create or replace view public.public_news
with (security_invoker = true)
as
select id, title, category, summary, content, location, image_path, published_on, created_at, updated_at
from public.news
where status = 'published';

create or replace view public.public_videos
with (security_invoker = true)
as
select id, youtube_id, title, description, published_at, views, created_at
from public.videos
where status = 'published';

create or replace view public.public_social_links
with (security_invoker = true)
as
select network, url
from public.social_links
where enabled;

grant select on public.public_plans, public.public_news, public.public_videos, public.public_social_links to anon, authenticated;
revoke all on function public.claim_project_request(text) from public, anon, authenticated;
revoke all on function public.complete_project_request(text, boolean) from public, anon, authenticated;
revoke all on function public.apply_saspay_payment(uuid, text, text, bigint, text, text, text)
  from public, anon, authenticated;
revoke all on function public.claim_plan_download(uuid, text) from public, anon, authenticated;
revoke all on function public.release_plan_download(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_project_request(text) to service_role;
grant execute on function public.complete_project_request(text, boolean) to service_role;
grant execute on function public.apply_saspay_payment(uuid, text, text, bigint, text, text, text)
  to service_role;
grant execute on function public.claim_plan_download(uuid, text) to service_role;
grant execute on function public.release_plan_download(uuid, text, timestamptz) to service_role;

-- Policies are recreated below so this migration can safely be rerun.
drop policy if exists "admins manage admin users" on public.admin_users;
drop policy if exists "public reads stats" on public.site_stats;
drop policy if exists "public reads published plans" on public.plans;
drop policy if exists "public reads published news" on public.news;
drop policy if exists "public reads published videos" on public.videos;
drop policy if exists "public reads enabled social links" on public.social_links;
drop policy if exists "admins manage stats" on public.site_stats;
drop policy if exists "admins manage settings" on public.site_settings;
drop policy if exists "admins manage plans" on public.plans;
drop policy if exists "admins manage news" on public.news;
drop policy if exists "admins manage videos" on public.videos;
drop policy if exists "admins manage social links" on public.social_links;
drop policy if exists "public newsletter signup" on public.newsletter_subscribers;
drop policy if exists "admins manage newsletter" on public.newsletter_subscribers;
drop policy if exists "public submit project lead" on public.project_leads;
drop policy if exists "admins manage project leads" on public.project_leads;
drop policy if exists "admins manage orders" on public.plan_orders;
drop policy if exists "admins manage payment events" on public.payment_events;
drop policy if exists "admins manage private plan files" on storage.objects;
drop policy if exists "admins manage public site media" on storage.objects;

create policy "admins manage admin users" on public.admin_users for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select (id, slug, name, type, surface, surfaces, price, description, cover_path, status, created_at, updated_at, quiz_criteria) on public.plans to anon, authenticated;
grant select on public.news, public.videos, public.social_links to anon, authenticated;
create policy "public reads stats" on public.site_stats for select to anon, authenticated using (true);
create policy "public reads published plans" on public.plans for select to anon, authenticated using (status = 'published');
create policy "public reads published news" on public.news for select to anon, authenticated using (status = 'published');
create policy "public reads published videos" on public.videos for select to anon, authenticated using (status = 'published');
create policy "public reads enabled social links" on public.social_links for select to anon, authenticated using (enabled);
create policy "admins manage stats" on public.site_stats for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage settings" on public.site_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage plans" on public.plans for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage news" on public.news for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage videos" on public.videos for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage social links" on public.social_links for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage newsletter" on public.newsletter_subscribers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage project leads" on public.project_leads for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage orders" on public.plan_orders for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage payment events" on public.payment_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- No client role may read private order data, payment payloads, or PDF paths.
revoke all on public.admin_users, public.site_settings, public.plans, public.news, public.videos,
  public.social_links, public.project_leads, public.plan_orders, public.payment_events
  from anon;
revoke select on public.plan_orders, public.payment_events, public.project_leads from authenticated;
revoke insert on public.newsletter_subscribers, public.project_leads from anon, authenticated;
revoke all on public.project_request_receipts from anon, authenticated;
revoke select on public.site_stats from anon, authenticated;
revoke select (project_requests) on public.site_stats from anon, authenticated;
grant select (projects, experience, collaborators, cities, clients)
  on public.site_stats to anon, authenticated;
grant select (id, slug, name, type, surface, surfaces, price, description, cover_path, status, created_at, updated_at, quiz_criteria) on public.plans to anon, authenticated;
grant select on public.news, public.videos, public.social_links to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plans-private', 'plans-private', false, 52428800, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

create policy "admins manage private plan files"
on storage.objects for all to authenticated
using (bucket_id = 'plans-private' and public.is_admin())
with check (bucket_id = 'plans-private' and public.is_admin());

create policy "admins manage public site media"
on storage.objects for all to authenticated
using (bucket_id = 'site-media' and public.is_admin())
with check (bucket_id = 'site-media' and public.is_admin());

-- The backend must create a short-lived signed URL only after a paid order.
-- The public site-media bucket serves published cover images only.
-- Do not add an anon SELECT policy to storage.objects for the private PDF bucket.

insert into public.site_stats (id) values (true) on conflict (id) do nothing;


-- Visites, campagnes newsletter et suivi des téléchargements
-- (voir supabase/migrations/20261229090000_visits_newsletter_downloads.sql).

do $$
declare constraint_name text;
begin
  select con.conname into constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public' and rel.relname = 'newsletter_subscribers'
    and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%unsubscribed%';
  if constraint_name is not null then
    execute format('alter table public.newsletter_subscribers drop constraint %I', constraint_name);
  end if;
end $$;

alter table public.newsletter_subscribers
  add constraint newsletter_subscribers_status_check
  check (status in ('active', 'unsubscribed', 'invalid'));

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  path text not null check (char_length(path) between 1 and 300),
  visitor_hash text check (visitor_hash is null or visitor_hash ~ '^[a-f0-9]{64}$'),
  visited_at timestamptz not null default now()
);
create index if not exists site_visits_visited_at_idx on public.site_visits (visited_at desc);

create table if not exists public.newsletter_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (char_length(subject) between 1 and 220),
  title text not null check (char_length(title) between 1 and 220),
  content text not null check (char_length(content) between 1 and 20000),
  image_path text,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.newsletter_sends (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.newsletter_campaigns(id) on delete cascade,
  subscriber_id uuid not null references public.newsletter_subscribers(id) on delete cascade,
  email citext not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, subscriber_id)
);
create index if not exists newsletter_sends_campaign_status_idx
  on public.newsletter_sends (campaign_id, status);

create table if not exists public.plan_download_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.plan_orders(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  downloaded_at timestamptz not null default now()
);
create index if not exists plan_download_events_downloaded_at_idx
  on public.plan_download_events (downloaded_at desc);

drop trigger if exists newsletter_campaigns_set_updated_at on public.newsletter_campaigns;
create trigger newsletter_campaigns_set_updated_at
  before update on public.newsletter_campaigns
  for each row execute function private.set_updated_at();

drop trigger if exists newsletter_sends_set_updated_at on public.newsletter_sends;
create trigger newsletter_sends_set_updated_at
  before update on public.newsletter_sends
  for each row execute function private.set_updated_at();

alter table public.site_visits enable row level security;
alter table public.newsletter_campaigns enable row level security;
alter table public.newsletter_sends enable row level security;
alter table public.plan_download_events enable row level security;

revoke all on public.site_visits, public.newsletter_campaigns,
  public.newsletter_sends, public.plan_download_events
  from anon, authenticated;
grant select, insert, update, delete on public.site_visits,
  public.newsletter_campaigns, public.newsletter_sends,
  public.plan_download_events to service_role;
grant usage, select on all sequences in schema public to service_role;
