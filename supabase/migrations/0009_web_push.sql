-- Web push: each device's subscription, plus a trigger that hands new notifications
-- to the send-push Edge Function. Additive and safe to re-run.
-- Sending stays off until the two Vault secrets exist (see README, "Push notifications").

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- only real browser push services, so the sender can't be pointed at any other address
  endpoint text not null unique check (
    length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  ),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists push_read on public.push_subscriptions;
create policy push_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_delete on public.push_subscriptions;
create policy push_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, delete on public.push_subscriptions to service_role;
    grant select on public.notifications to service_role;
  end if;
end $$;

-- Saving goes through a function so a shared phone moves to whoever is signed in now:
-- the previous account must stop receiving notifications on that device.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  delete from push_subscriptions where endpoint = p_endpoint and user_id <> uid;
  insert into push_subscriptions(user_id, endpoint, p256dh, auth) values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- keep at most 10 devices per person
  delete from push_subscriptions where user_id = uid and id not in (
    select id from push_subscriptions where user_id = uid order by created_at desc limit 10);
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise warning 'pg_net is not available; push sending stays off';
end $$;

-- pg_net only sends after the transaction commits. Any failure here is swallowed:
-- a push problem must never block saving money records.
create or replace function public.notifications_push()
returns trigger language plpgsql security definer set search_path = public as $$
declare fn_url text; secret text;
begin
  if not exists (select 1 from push_subscriptions where user_id = new.user_id) then return new; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into fn_url using 'taya_push_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into secret using 'taya_push_secret';
  if fn_url is null or secret is null then return new; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    using fn_url, jsonb_build_object('id', new.id),
          jsonb_build_object('Content-Type', 'application/json', 'x-taya-push-secret', secret);
  return new;
exception when others then
  return new;
end $$;
revoke all on function public.notifications_push() from public, anon, authenticated;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.notifications_push();
