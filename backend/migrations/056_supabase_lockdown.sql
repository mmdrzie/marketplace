-- 056_supabase_lockdown.sql
-- Supabase publishes schema `public` through PostgREST and, by default, grants
-- the `anon` and `authenticated` roles access to objects created there. This
-- API talks to Postgres directly and authorises every request itself, so those
-- roles must not be able to read or write application data — otherwise the
-- public anon key would expose the whole database.
--
-- The migration is a no-op on plain PostgreSQL (the roles do not exist) and
-- never touches `service_role`, which Supabase reserves for server-side work
-- and which bypasses RLS.
--
-- If PostgREST access is ever needed intentionally, re-grant it per table and
-- add explicit RLS policies instead of removing this migration.

DO $$
DECLARE
  role_name text;
BEGIN
  FOR role_name IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', role_name);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE '[056] could not revoke table privileges from %', role_name;
    END;

    BEGIN
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE '[056] could not revoke sequence privileges from %', role_name;
    END;

    BEGIN
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE '[056] could not revoke function privileges from %', role_name;
    END;

    BEGIN
      EXECUTE format('REVOKE CREATE ON SCHEMA public FROM %I', role_name);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE '[056] could not revoke CREATE on public from %', role_name;
    END;

    -- Stop the next `CREATE TABLE` from handing privileges back to the role.
    -- Applies to objects created by the role running migrations (postgres).
    BEGIN
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', role_name);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE '[056] could not change default privileges for %', role_name;
    END;
  END LOOP;
END $$;
