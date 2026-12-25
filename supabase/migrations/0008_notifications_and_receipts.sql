-- =============================================================================
-- Taya 0008: friendlier notifications, preferences, delete alerts, receipt limits
-- Run AFTER 0007, in Supabase: SQL Editor -> New query -> paste -> Run.
-- Additive and safe to re-run. No expense, share or payment is touched, and the
-- functions that save money records are not changed.
-- =============================================================================

alter type public.notification_type add value if not exists 'expense_deleted';

-- ---------------------------------------------------------------------------
-- What each person wants to hear about (no row = everything on)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  expense_added   boolean not null default true,
  expense_changes boolean not null default true,   -- edits and deletions
  settlements     boolean not null default true,
  reminders       boolean not null default true,
  only_involved   boolean not null default false,  -- skip expenses I'm not part of
  updated_at      timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
drop policy if exists prefs_read on public.notification_preferences;
create policy prefs_read on public.notification_preferences for select to authenticated using (user_id = auth.uid());
drop policy if exists prefs_insert on public.notification_preferences;
create policy prefs_insert on public.notification_preferences for insert to authenticated with check (user_id = auth.uid());
drop policy if exists prefs_update on public.notification_preferences;
create policy prefs_update on public.notification_preferences for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.notification_preferences to authenticated;

-- ---------------------------------------------------------------------------
-- Wording helpers (internal: not callable from the API)
-- ---------------------------------------------------------------------------
create or replace function public.taya_peso(c bigint) returns text language sql immutable as $$
  select '₱' || to_char(c / 100.0, 'FM999,999,999,990.00');
$$;

create or replace function public.taya_name(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(nickname, ''), split_part(full_name, ' ', 1)) from public.profiles where id = uid), 'Someone');
$$;
revoke execute on function public.taya_name(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Every notification passes through here: apply the person's preferences and
-- write the message. A problem here must never block saving money records.
-- ---------------------------------------------------------------------------
create or replace function public.notifications_compose() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.notification_preferences;
  kind text := new.type::text;
  gname text; actor text := public.taya_name(auth.uid());
  e record; s record; mine bigint; i_paid boolean; involved boolean; payers text; detail text; old_id uuid;
begin
  select * into p from public.notification_preferences where user_id = new.user_id;
  select name into gname from public.groups where id = new.group_id;
  gname := coalesce(gname, 'your group');

  if kind in ('expense_added', 'expense_updated') then
    select id, name, amount_centavos, status into e from public.expenses where id = (new.data->>'expense_id')::uuid;
    if not found then return new; end if;
    select share_centavos into mine from public.expense_splits where expense_id = e.id and user_id = new.user_id;
    select exists (select 1 from public.expense_payments where expense_id = e.id and user_id = new.user_id) into i_paid;
    involved := mine is not null or i_paid;
    if (kind = 'expense_added' and coalesce(p.expense_added, true) = false)
       or (kind = 'expense_updated' and coalesce(p.expense_changes, true) = false)
       or (coalesce(p.only_involved, false) and not involved) then
      return null;
    end if;

    select string_agg(case when user_id = new.user_id then 'ikaw' else public.taya_name(user_id) end, ', ' order by amount_centavos desc)
      into payers from public.expense_payments where expense_id = e.id;
    detail := case when mine is not null then ' Share mo: ' || public.taya_peso(mine) || '.' else ' Hindi ka kasama sa hatian.' end
           || case when e.status = 'pending' then ' Wala pang nagbabayad.' else ' Nagbayad: ' || coalesce(payers, '?') || '.' end;

    if kind = 'expense_added' then
      new.title := case when involved then 'May bagong ambagan sa ' || gname || '!' else 'May bagong gastos sa ' || gname end;
      new.body := actor || ' added “' || e.name || '” (' || public.taya_peso(e.amount_centavos) || ').' || detail;
    else
      new.title := 'Uy, may binago sa ' || gname || '. Paki-check!';
      new.body := actor || ' updated “' || e.name || '” (' || public.taya_peso(e.amount_centavos) || ').' || detail;
      -- several edits in a row stay one notification
      select id into old_id from public.notifications
       where user_id = new.user_id and type::text = 'expense_updated' and read_at is null
         and data->>'expense_id' = new.data->>'expense_id' and created_at > now() - interval '10 minutes'
       limit 1;
      if old_id is not null then
        update public.notifications set title = new.title, body = new.body, created_at = now() where id = old_id;
        return null;
      end if;
    end if;

  elsif kind = 'expense_deleted' then
    if coalesce(p.expense_changes, true) = false
       or (coalesce(p.only_involved, false) and not coalesce((new.data->>'involved')::boolean, false)) then
      return null;
    end if;
    new.title := 'May binurang gastos sa ' || gname;
    new.body := actor || ' deleted “' || (new.data->>'name') || '” (' || public.taya_peso((new.data->>'amount_centavos')::bigint) || ').'
      || case when new.data->>'share_centavos' is not null
              then ' Share mo dati: ' || public.taya_peso((new.data->>'share_centavos')::bigint) || '.' else '' end;

  elsif kind in ('payment_marked', 'payment_confirmed', 'payment_rejected') then
    if coalesce(p.settlements, true) = false then return null; end if;
    select from_user, to_user, amount_centavos, created_by into s from public.settlements where id = (new.data->>'settlement_id')::uuid;
    if not found then return new; end if;
    if kind = 'payment_marked' and s.created_by = s.from_user then
      new.title := 'Na-settle na raw ni ' || public.taya_name(s.from_user) || ' ang share niya!';
      new.body := public.taya_peso(s.amount_centavos) || ' sa ' || gname || '. Paki-confirm kung natanggap mo.';
    elsif kind = 'payment_marked' then
      new.title := 'May na-record na bayad mo sa ' || gname;
      new.body := public.taya_name(s.to_user) || ' recorded ' || public.taya_peso(s.amount_centavos) || ' from you. Waiting for confirmation.';
    elsif kind = 'payment_confirmed' then
      new.title := 'Ayos! Na-confirm ni ' || public.taya_name(s.to_user) || ' ang bayad mo';
      new.body := public.taya_peso(s.amount_centavos) || ' sa ' || gname || ' is settled.';
    else
      new.title := 'Hindi pa na-confirm ni ' || public.taya_name(s.to_user) || ' ang bayad mo';
      new.body := public.taya_peso(s.amount_centavos) || ' sa ' || gname || '. Paki-check at subukan ulit.';
    end if;

  elsif kind = 'settlement_reminder' then
    if coalesce(p.reminders, true) = false then return null; end if;
    new.title := 'Paalala lang from ' || public.taya_name((new.data->>'from')::uuid);
    new.body := 'Pa-settle naman ng ' || public.taya_peso((new.data->>'amount_centavos')::bigint) || ' sa ' || gname || ' kapag kaya mo na.';
  else
    return new;
  end if;

  new.data := new.data || jsonb_build_object('v', 2); -- the app shows title/body as written
  return new;
exception when others then
  raise warning 'taya notification wording failed: %', sqlerrm;
  return new;
end $$;
drop trigger if exists notifications_compose on public.notifications;
create trigger notifications_compose before insert on public.notifications
  for each row execute function public.notifications_compose();

-- ---------------------------------------------------------------------------
-- Tell people when an expense is deleted (not when a whole group is deleted)
-- ---------------------------------------------------------------------------
create or replace function public.expenses_notify_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.groups where id = old.group_id) then
    return old;
  end if;
  insert into public.notifications (user_id, group_id, type, title, data)
  select m.user_id, old.group_id, 'expense_deleted'::public.notification_type, 'May binurang gastos',
         jsonb_build_object(
           'expense_id', old.id, 'name', old.name, 'amount_centavos', old.amount_centavos,
           'share_centavos', (select share_centavos from public.expense_splits where expense_id = old.id and user_id = m.user_id),
           'involved', exists (select 1 from public.expense_splits where expense_id = old.id and user_id = m.user_id)
                    or exists (select 1 from public.expense_payments where expense_id = old.id and user_id = m.user_id))
  from public.group_members m where m.group_id = old.group_id and m.user_id <> auth.uid();
  return old;
end $$;
drop trigger if exists expenses_notify_delete on public.expenses;
create trigger expenses_notify_delete before delete on public.expenses
  for each row execute function public.expenses_notify_delete();

-- ---------------------------------------------------------------------------
-- Receipts stay private (0001 policies: group members only). Add size/type limits.
-- ---------------------------------------------------------------------------
update storage.buckets
   set public = false, file_size_limit = 5242880,
       allowed_mime_types = array['image/png','image/jpeg','image/webp','image/heic','image/heif','application/pdf']
 where id = 'receipts';
