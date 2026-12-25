-- Keeps the push keys inside the database (Supabase Vault, encrypted), so nothing has to be
-- copied by hand. Only the server-side sender (service role) can read them. Safe to re-run.

-- The shared secret between the trigger and the sender is made here and never leaves Supabase.
do $$ begin
  if to_regclass('vault.decrypted_secrets') is not null then
    if not exists (select 1 from vault.decrypted_secrets where name = 'taya_push_secret') then
      perform vault.create_secret(
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'taya_push_secret');
    end if;
  end if;
end $$;

create or replace function public.push_config()
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb;
begin
  execute $q$select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
    from vault.decrypted_secrets
    where name in ('taya_push_secret', 'taya_vapid_public', 'taya_vapid_private', 'taya_push_subject')$q$
    into cfg;
  return cfg;
end $$;

-- Saves the key pair once. Later calls change nothing, because new keys would
-- silently break every device that already turned notifications on.
create or replace function public.push_store_keys(p_public text, p_private text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('taya_push_keys'));
  if public.push_config() ? 'taya_vapid_public' then return; end if;
  execute 'select vault.create_secret($1, $2)' using p_public, 'taya_vapid_public';
  execute 'select vault.create_secret($1, $2)' using p_private, 'taya_vapid_private';
end $$;

revoke all on function public.push_config() from public, anon, authenticated;
revoke all on function public.push_store_keys(text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_config() to service_role;
    grant execute on function public.push_store_keys(text, text) to service_role;
  end if;
end $$;
