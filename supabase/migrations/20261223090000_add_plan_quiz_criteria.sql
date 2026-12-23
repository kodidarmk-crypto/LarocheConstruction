alter table public.plans
  add column if not exists quiz_criteria jsonb not null default '{}'::jsonb
  check (jsonb_typeof(quiz_criteria) = 'object');

create or replace view public.public_plans
with (security_invoker = true)
as
select id, slug, name, type, surface, surfaces, price, description, cover_path, status, created_at, updated_at, quiz_criteria
from public.plans
where status = 'published';

grant select (id, slug, name, type, surface, surfaces, price, description, cover_path, status, created_at, updated_at, quiz_criteria)
  on public.plans to anon, authenticated;
