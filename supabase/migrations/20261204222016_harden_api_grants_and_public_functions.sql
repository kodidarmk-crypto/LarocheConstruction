-- Tighten Supabase Data API grants for Laroche Construction.
-- The Next.js application accesses data only through server-side handlers
-- using service_role; browser clients call /api routes, not PostgREST tables.
-- Preserve SELECT-only access to published/public projections.

-- Keep the citext type available through the database search_path while
-- removing extension objects from the exposed public schema.
ALTER EXTENSION citext SET SCHEMA extensions;

-- RLS policies retain the function OID dependency when it moves. Keep
-- EXECUTE for authenticated so those policies can still evaluate it, but
-- remove the function from the exposed public API schema and pin an empty
-- search_path. The body uses schema-qualified object references.
ALTER FUNCTION public.is_admin() SET SCHEMA private;
ALTER FUNCTION private.is_admin() SET search_path = '';
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

-- Remove broad table/view grants from API roles and PUBLIC. The server-side
-- service_role grants remain unchanged. Column-level ACLs are separate from
-- relation ACLs, so remove those as well before regranting a narrow whitelist.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

DO $revoke_column_grants$
DECLARE
  grant_record record;
BEGIN
  FOR grant_record IN
    SELECT grantee, table_schema, table_name, column_name, privilege_type
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND grantee IN ('PUBLIC', 'anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE %s (%I) ON TABLE %I.%I FROM %s',
      grant_record.privilege_type,
      grant_record.column_name,
      grant_record.table_schema,
      grant_record.table_name,
      CASE
        WHEN grant_record.grantee = 'PUBLIC' THEN 'PUBLIC'
        ELSE quote_ident(grant_record.grantee)
      END
    );
  END LOOP;
END;
$revoke_column_grants$;

-- Tighten defaults for objects created by postgres, the owner of the
-- application tables and the role used to apply this migration. Supabase's
-- separate supabase_admin role is platform-managed and cannot be changed by
-- this project connection.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Public read-only base-table access is restricted to fields needed by the
-- published projections. RLS continues to filter by publication/enabled state.
GRANT SELECT (id, projects, experience, collaborators, cities, clients)
  ON TABLE public.site_stats TO anon, authenticated;
GRANT SELECT (id, slug, name, type, surface, surfaces, price, description,
              cover_path, status, created_at, updated_at, characteristics)
  ON TABLE public.plans TO anon, authenticated;
GRANT SELECT (id, title, category, summary, content, location, image_path,
              published_on, status, created_at, updated_at)
  ON TABLE public.news TO anon, authenticated;
GRANT SELECT (id, youtube_id, title, description, published_at, views,
              status, created_at, updated_at)
  ON TABLE public.videos TO anon, authenticated;
GRANT SELECT (network, url, enabled)
  ON TABLE public.social_links TO anon, authenticated;

GRANT SELECT ON TABLE public.public_plans, public.public_news,
  public.public_videos, public.public_social_links TO anon, authenticated;
