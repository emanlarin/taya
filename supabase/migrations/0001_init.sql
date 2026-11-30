-- =============================================================================
-- Taya — Sino ang taya?
-- Initial schema, constraints, indexes, RLS policies and RPC functions.
-- Money is stored as INTEGER CENTAVOS (bigint). Never floats.
-- Run in the Supabase SQL editor or via `supabase db push`.
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type member_role       as enum ('owner', 'admin', 'member');
create type split_method      as enum ('equal','unequal','percentage','shares','itemized','custom','accommodation');
create type settlement_status as enum ('pending', 'confirmed', 'rejected');
create type notification_type as enum ('group_invite','expense_added','expense_updated','settlement_reminder','payment_marked','payment_confirmed','payment_rejected');

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users — Supabase owns the "users" table)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 1 and 80),
  nickname    text check (char_length(nickname) <= 30),
  avatar_url  text,
  gcash_number text,            -- future: payment integrations
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- auto-create a profile on sign-up
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- categories (seeded; future: per-group custom categories)
-- ---------------------------------------------------------------------------
create table public.categories (
  id    smallint generated always as identity primary key,
  slug  text not null unique,
  label text not null,
  emoji text not null,
  kind  text not null check (kind in ('group','expense','both'))
);

insert into public.categories (slug,label,emoji,kind) values
  ('dining','Dining','🍽️','both'),
  ('travel','Travel','🧳','both'),
  ('accommodation','Accommodation','🏡','both'),
  ('household','Household','🧺','both'),
  ('events','Events','🎉','both'),
  ('transport','Transport & Gas','⛽','expense'),
  ('groceries','Groceries','🛒','expense'),
  ('others','Others','✨','both');

-- ---------------------------------------------------------------------------
-- groups & members
-- ---------------------------------------------------------------------------
create table public.groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 80),
  description  text check (char_length(description) <= 500),
  category_id  smallint references public.categories(id),
  invite_code  text not null unique default upper(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  currency     char(3) not null default 'PHP',          -- future: multi-currency
  created_by   uuid not null references public.profiles(id),
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table public.group_members (
  group_id   uuid not null references public.groups(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       member_role not null default 'member',
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members(user_id);

-- ---------------------------------------------------------------------------
-- expenses & splits
-- ---------------------------------------------------------------------------
create table public.expenses (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 120),
  amount_centavos bigint not null check (amount_centavos > 0),
  category_id     smallint references public.categories(id),
  expense_date    date not null default current_date,
  paid_by         uuid not null references public.profiles(id),
  split_method    split_method not null,
  split_meta      jsonb not null default '{}'::jsonb,   -- items, nights, percents… for re-editing
  notes           text check (char_length(notes) <= 1000),
  receipt_path    text,                                  -- Supabase Storage object path
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index expenses_group_date_idx on public.expenses(group_id, expense_date desc, created_at desc);

create table public.expense_splits (
  expense_id     uuid not null references public.expenses(id) on delete cascade,
  user_id        uuid not null references public.profiles(id),
  share_centavos bigint not null check (share_centavos >= 0),
  primary key (expense_id, user_id)
);
create index expense_splits_user_idx on public.expense_splits(user_id);

-- Invariant enforced in the database: splits must add up to the expense amount.
-- Deferred so an expense and its splits can be inserted in one transaction.
create or replace function public.assert_splits_match() returns trigger
language plpgsql as $$
declare
  eid uuid := coalesce(new.expense_id, old.expense_id);
  total bigint; allocated bigint;
begin
  select amount_centavos into total from public.expenses where id = eid;
  if total is null then return null; end if;               -- expense deleted
  select coalesce(sum(share_centavos),0) into allocated from public.expense_splits where expense_id = eid;
  if allocated <> total then
    raise exception 'Splits (%) do not add up to expense amount (%)', allocated, total
      using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger expense_splits_sum_check
  after insert or update or delete on public.expense_splits
  deferrable initially deferred
  for each row execute function public.assert_splits_match();

create or replace function public.assert_splits_match_expense() returns trigger
language plpgsql as $$
declare allocated bigint;
begin
  select coalesce(sum(share_centavos),0) into allocated from public.expense_splits where expense_id = new.id;
  if allocated <> new.amount_centavos then
    raise exception 'Splits (%) do not add up to expense amount (%)', allocated, new.amount_centavos
      using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger expense_amount_sum_check
  after update of amount_centavos on public.expenses
  deferrable initially deferred
  for each row execute function public.assert_splits_match_expense();

-- ---------------------------------------------------------------------------
-- settlements (payments between members)
-- A payer *claims* to have paid (pending). Balances only change when the
-- receiver confirms. Nothing is ever marked paid automatically.
-- ---------------------------------------------------------------------------
create table public.settlements (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups(id) on delete cascade,
  from_user       uuid not null references public.profiles(id),
  to_user         uuid not null references public.profiles(id),
  amount_centavos bigint not null check (amount_centavos > 0),
  status          settlement_status not null default 'pending',
  method          text,                  -- 'cash','gcash','maya','bank' (free text for now)
  note            text check (char_length(note) <= 300),
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  responded_at    timestamptz,
  check (from_user <> to_user)
);
create index settlements_group_idx on public.settlements(group_id, created_at desc);

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  group_id   uuid references public.groups(id) on delete cascade,
  type       notification_type not null,
  title      text not null,
  body       text,
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions for RLS (security definer avoids recursive policy checks)
-- ---------------------------------------------------------------------------
create or replace function public.is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.is_group_admin(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members
                 where group_id = gid and user_id = auth.uid() and role in ('owner','admin'));
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.categories     enable row level security;
alter table public.groups         enable row level security;
alter table public.group_members  enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements    enable row level security;
alter table public.notifications  enable row level security;

-- categories: readable by any signed-in user
create policy categories_read on public.categories for select to authenticated using (true);

-- profiles: you can see yourself and people who share a group with you
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or exists (
    select 1 from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- groups
create policy groups_read on public.groups for select to authenticated
  using (public.is_group_member(id));
create policy groups_insert on public.groups for insert to authenticated
  with check (created_by = auth.uid());
create policy groups_update on public.groups for update to authenticated
  using (public.is_group_admin(id)) with check (public.is_group_admin(id));
create policy groups_delete on public.groups for delete to authenticated
  using (exists (select 1 from public.group_members where group_id = id and user_id = auth.uid() and role = 'owner'));

-- group_members: members see co-members; admins remove others; anyone can leave.
-- Joining goes through join_group_by_code() so invite codes are never guessable via table reads.
create policy members_read on public.group_members for select to authenticated
  using (public.is_group_member(group_id));
create policy members_delete on public.group_members for delete to authenticated
  using (user_id = auth.uid() or (public.is_group_admin(group_id) and role <> 'owner'));
create policy members_update_role on public.group_members for update to authenticated
  using (exists (select 1 from public.group_members m where m.group_id = group_members.group_id and m.user_id = auth.uid() and m.role = 'owner'))
  with check (true);

-- expenses: members read; members create (as themselves); creator or admin edits/deletes
create policy expenses_read on public.expenses for select to authenticated
  using (public.is_group_member(group_id));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = auth.uid());
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_group_member(group_id) and (created_by = auth.uid() or public.is_group_admin(group_id)));
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.is_group_member(group_id) and (created_by = auth.uid() or public.is_group_admin(group_id)));

-- expense_splits follow their expense
create policy splits_read on public.expense_splits for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)));
create policy splits_write on public.expense_splits for all to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)
                 and (e.created_by = auth.uid() or public.is_group_admin(e.group_id))))
  with check (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)
                 and (e.created_by = auth.uid() or public.is_group_admin(e.group_id))));

-- settlements: members read; the payer creates a *pending* claim; only the receiver responds
create policy settlements_read on public.settlements for select to authenticated
  using (public.is_group_member(group_id));
create policy settlements_insert on public.settlements for insert to authenticated
  with check (
    public.is_group_member(group_id)
    and created_by = auth.uid()
    and status = 'pending'
    and (from_user = auth.uid() or to_user = auth.uid())
  );
create policy settlements_respond on public.settlements for update to authenticated
  using (to_user = auth.uid() and status = 'pending')
  with check (to_user = auth.uid() and status in ('confirmed','rejected'));
create policy settlements_delete_pending on public.settlements for delete to authenticated
  using (created_by = auth.uid() and status = 'pending');

-- notifications: strictly your own
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());
-- inserts happen only via triggers / security-definer functions below

-- ---------------------------------------------------------------------------
-- RPC: create a group and make the caller its owner (atomic)
-- ---------------------------------------------------------------------------
create or replace function public.create_group(p_name text, p_description text, p_category smallint)
returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.groups (name, description, category_id, created_by)
  values (p_name, p_description, p_category, auth.uid()) returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'owner');
  return gid;
end $$;

-- ---------------------------------------------------------------------------
-- RPC: join with invite code
-- ---------------------------------------------------------------------------
create or replace function public.join_group_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into gid from public.groups where invite_code = upper(trim(p_code)) and archived_at is null;
  if gid is null then raise exception 'Invalid or expired invite code'; end if;
  insert into public.group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

-- ---------------------------------------------------------------------------
-- RPC: rotate invite code (admin only)
-- ---------------------------------------------------------------------------
create or replace function public.rotate_invite_code(p_group uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare c text := upper(substr(encode(gen_random_bytes(6),'hex'),1,8));
begin
  if not public.is_group_admin(p_group) then raise exception 'Not allowed'; end if;
  update public.groups set invite_code = c where id = p_group;
  return c;
end $$;

-- ---------------------------------------------------------------------------
-- RPC: save an expense + splits atomically. The server re-validates that the
-- splits sum to the amount and that everyone involved belongs to the group.
-- (The deferred constraint trigger above is the final safety net.)
-- p_splits: [{"user_id":"…","share_centavos":123}, …]
-- ---------------------------------------------------------------------------
create or replace function public.save_expense(
  p_expense_id uuid, p_group uuid, p_name text, p_amount bigint, p_category smallint,
  p_date date, p_paid_by uuid, p_method split_method, p_meta jsonb, p_notes text,
  p_receipt text, p_splits jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare eid uuid; s jsonb; total bigint := 0; n int := 0; is_new boolean := p_expense_id is null;
begin
  if not public.is_group_member(p_group) then raise exception 'Not a member of this group'; end if;
  if p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_paid_by) then
    raise exception 'Payer is not in this group';
  end if;

  for s in select * from jsonb_array_elements(p_splits) loop
    if not exists (select 1 from public.group_members where group_id = p_group and user_id = (s->>'user_id')::uuid) then
      raise exception 'Split participant is not in this group';
    end if;
    total := total + (s->>'share_centavos')::bigint;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'At least one participant is required'; end if;
  if total <> p_amount then raise exception 'Splits (%) do not add up to the amount (%)', total, p_amount; end if;

  if is_new then
    insert into public.expenses (group_id,name,amount_centavos,category_id,expense_date,paid_by,split_method,split_meta,notes,receipt_path,created_by)
    values (p_group,p_name,p_amount,p_category,p_date,p_paid_by,p_method,coalesce(p_meta,'{}'),p_notes,p_receipt,auth.uid())
    returning id into eid;
  else
    update public.expenses set name=p_name, amount_centavos=p_amount, category_id=p_category, expense_date=p_date,
      paid_by=p_paid_by, split_method=p_method, split_meta=coalesce(p_meta,'{}'), notes=p_notes,
      receipt_path=coalesce(p_receipt, receipt_path), updated_at=now()
    where id = p_expense_id and group_id = p_group
      and (created_by = auth.uid() or public.is_group_admin(p_group))
    returning id into eid;
    if eid is null then raise exception 'Expense not found or not allowed'; end if;
    delete from public.expense_splits where expense_id = eid;
  end if;

  insert into public.expense_splits (expense_id, user_id, share_centavos)
  select eid, (x->>'user_id')::uuid, (x->>'share_centavos')::bigint from jsonb_array_elements(p_splits) x;

  -- notify everyone involved except the actor
  insert into public.notifications (user_id, group_id, type, title, body, data)
  select m.user_id, p_group,
         case when is_new then 'expense_added'::notification_type else 'expense_updated'::notification_type end,
         case when is_new then 'Bagong gastos: ' || p_name else 'Na-update ang gastos: ' || p_name end,
         null, jsonb_build_object('expense_id', eid)
  from public.group_members m where m.group_id = p_group and m.user_id <> auth.uid();

  return eid;
end $$;

-- ---------------------------------------------------------------------------
-- Settlement notifications
-- ---------------------------------------------------------------------------
create or replace function public.notify_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, group_id, type, title, data)
    values (case when new.created_by = new.from_user then new.to_user else new.from_user end,
            new.group_id, 'payment_marked', 'May bayad na kailangang i-confirm',
            jsonb_build_object('settlement_id', new.id));
  elsif tg_op = 'UPDATE' and new.status <> old.status then
    new.responded_at := now();
    insert into public.notifications (user_id, group_id, type, title, data)
    values (new.from_user, new.group_id,
            case when new.status = 'confirmed' then 'payment_confirmed'::notification_type else 'payment_rejected'::notification_type end,
            case when new.status = 'confirmed' then 'Na-confirm ang bayad mo' else 'Hindi na-confirm ang bayad mo' end,
            jsonb_build_object('settlement_id', new.id));
  end if;
  return new;
end $$;

create trigger settlements_notify_ins after insert on public.settlements
  for each row execute function public.notify_settlement();
create trigger settlements_notify_upd before update on public.settlements
  for each row execute function public.notify_settlement();

-- ---------------------------------------------------------------------------
-- RPC: remind a member to settle (rate-limited: once per 24h per pair)
-- ---------------------------------------------------------------------------
create or replace function public.send_settlement_reminder(p_group uuid, p_to uuid, p_amount bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_group_member(p_group) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.notifications
             where user_id = p_to and group_id = p_group and type = 'settlement_reminder'
               and (data->>'from') = auth.uid()::text and created_at > now() - interval '24 hours') then
    raise exception 'Nakapag-paalala ka na ngayong araw.';
  end if;
  insert into public.notifications (user_id, group_id, type, title, data)
  values (p_to, p_group, 'settlement_reminder', 'Paalala sa bayad',
          jsonb_build_object('from', auth.uid(), 'amount_centavos', p_amount));
end $$;

-- ---------------------------------------------------------------------------
-- Storage: private receipts bucket, path = <group_id>/<expense_or_uuid>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('receipts','receipts', false) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('avatars','avatars', true)  on conflict do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_group_member(((storage.foldername(name))[1])::uuid));
create policy receipts_write on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_group_member(((storage.foldername(name))[1])::uuid));
create policy avatars_write on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- avatars bucket is public: anyone may read; users manage only their own folder
create policy avatars_read on storage.objects for select to public
  using (bucket_id = 'avatars');

-- ---------------------------------------------------------------------------
-- Table privileges for the Data API. RLS (above) still decides which ROWS a
-- user can touch; these grants only let signed-in users reach the tables.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
