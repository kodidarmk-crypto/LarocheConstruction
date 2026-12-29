-- Laroche Construction — visites du site, campagnes newsletter (file d'envoi),
-- suivi des téléchargements de plans. Appliquer dans Supabase SQL Editor
-- (ou via la CLI) sur le projet de production, puis redéployer le site.
-- Le backend Next.js accède à ces tables uniquement avec la clé service_role,
-- côté serveur ; aucun rôle anon/authenticated ne peut les lire directement.

-- Statut « invalid » : adresse rejetée définitivement (syntaxe invalide côté
-- fournisseur, doublon détecté, rebond permanent). Les doublons d'inscription
-- restent impossibles grâce à l'unicité de newsletter_subscribers.email.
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

-- Visites du site (beacon public, une ligne par page vue).
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  path text not null check (char_length(path) between 1 and 300),
  visitor_hash text check (visitor_hash is null or visitor_hash ~ '^[a-f0-9]{64}$'),
  visited_at timestamptz not null default now()
);
create index if not exists site_visits_visited_at_idx on public.site_visits (visited_at desc);

-- Campagnes newsletter composées dans l'admin.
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

-- File d'envoi : une ligne par destinataire et par campagne.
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

-- Suivi des téléchargements de plans payants (en plus de plan_orders.downloaded_at).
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
