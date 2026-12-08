-- ===========================================================================
-- 0003: Payment methods (QR codes / account details) + proof of payment
-- Additive. Safe to run after 0001 (and independent of 0002).
--
-- Design notes
--  * A "payment submission" IS the existing settlements row: a payer's claim
--    starts as 'pending' (shown as "Submitted / waiting"), and the receiver
--    moves it to 'confirmed' or 'rejected'. Balances only change on 'confirmed'.
--    We extend that row with the chosen method + an optional receipt instead of
--    creating a parallel table that could drift out of sync with balances.
--  * QR images and receipts live in PRIVATE buckets. The app serves them via
--    short-lived signed URLs; there are no public URLs.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Helper: do I share at least one group with this user?
-- ---------------------------------------------------------------------------
create or replace function public.shares_group_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select uid = auth.uid() or exists (
    select 1
    from public.group_members a
    join public.group_members b on b.group_id = a.group_id
    where a.user_id = auth.uid() and b.user_id = uid
  );
$$;

-- ---------------------------------------------------------------------------
-- payment_methods
-- ---------------------------------------------------------------------------
create table if not exists public.payment_methods (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  provider           text not null check (provider in ('gcash','maya','bpi','bdo','metrobank','unionbank','landbank','securitybank','other_bank','other')),
  account_name       text check (char_length(account_name) <= 100),
  account_identifier text check (char_length(account_identifier) <= 60),
  qr_path            text check (char_length(qr_path) <= 300),
  description        text check (char_length(description) <= 200),
  is_default         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- a method must give the payer something to pay with
  check (qr_path is not null or nullif(btrim(account_identifier), '') is not null)
);
create index if not exists payment_methods_user_idx on public.payment_methods(user_id, created_at);
create unique index if not exists payment_methods_one_default on public.payment_methods(user_id) where is_default;

alter table public.payment_methods enable row level security;

-- Owner manages their own. Group-mates can READ (needed to show "how to pay me").
drop policy if exists pm_read on public.payment_methods;
create policy pm_read on public.payment_methods for select to authenticated
  using (public.shares_group_with(user_id));
drop policy if exists pm_insert on public.payment_methods;
create policy pm_insert on public.payment_methods for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists pm_update on public.payment_methods;
create policy pm_update on public.payment_methods for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists pm_delete on public.payment_methods;
create policy pm_delete on public.payment_methods for delete to authenticated
  using (user_id = auth.uid());

-- Keep exactly one default per user: first method becomes default; choosing a new
-- default clears the old one; deleting the default promotes the oldest remaining.
create or replace function public.payment_methods_before_write() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and not exists (select 1 from public.payment_methods where user_id = new.user_id) then
    new.is_default := true;
  end if;
  if new.is_default then
    update public.payment_methods set is_default = false
     where user_id = new.user_id and is_default and id <> new.id;
  end if;
  return new;
end $$;
drop trigger if exists payment_methods_bw on public.payment_methods;
create trigger payment_methods_bw before insert or update on public.payment_methods
  for each row execute function public.payment_methods_before_write();

create or replace function public.payment_methods_after_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_default then
    update public.payment_methods set is_default = true
     where id = (select id from public.payment_methods where user_id = old.user_id order by created_at limit 1);
  end if;
  return old;
end $$;
drop trigger if exists payment_methods_ad on public.payment_methods;
create trigger payment_methods_ad after delete on public.payment_methods
  for each row execute function public.payment_methods_after_delete();

-- ---------------------------------------------------------------------------
-- settlements: which method was used + optional receipt
-- ---------------------------------------------------------------------------
alter table public.settlements
  add column if not exists payment_method_id uuid references public.payment_methods(id) on delete set null,
  add column if not exists receipt_path text check (char_length(receipt_path) <= 300);

-- The receiver may only change the STATUS of a claim (0001's policy lets them update any
-- column of a pending row). Method/receipt change only through attach_payment_proof().
create or replace function public.settlements_freeze_fields() returns trigger
language plpgsql as $$
begin
  if new.group_id <> old.group_id or new.from_user <> old.from_user or new.to_user <> old.to_user
     or new.amount_centavos <> old.amount_centavos or new.created_by <> old.created_by then
    raise exception 'Only the status of a payment can be changed';
  end if;
  if (new.payment_method_id is distinct from old.payment_method_id
      or new.receipt_path is distinct from old.receipt_path)
     and coalesce(current_setting('taya.allow_proof', true), '') <> '1' then
    raise exception 'Only the status of a payment can be changed';
  end if;
  return new;
end $$;

drop trigger if exists settlements_freeze on public.settlements;
create trigger settlements_freeze before update on public.settlements
  for each row execute function public.settlements_freeze_fields();

-- Payer attaches method + proof to THEIR OWN still-pending claim.
-- (security definer because the 0001 update policy belongs to the receiver)
create or replace function public.attach_payment_proof(p_settlement uuid, p_method uuid, p_receipt text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.settlements;
begin
  select * into s from public.settlements where id = p_settlement for update;
  if not found or s.from_user <> auth.uid() then raise exception 'Not your payment'; end if;
  if s.status <> 'pending' then raise exception 'This payment was already reviewed'; end if;
  if p_method is not null and not exists (
       select 1 from public.payment_methods where id = p_method and user_id = s.to_user) then
    raise exception 'That payment method does not belong to the recipient';
  end if;
  if p_receipt is not null and split_part(p_receipt, '/', 1) <> p_settlement::text then
    raise exception 'Invalid receipt path';
  end if;
  -- bypass the freeze trigger for this controlled update
  perform set_config('taya.allow_proof', '1', true);
  update public.settlements
     set payment_method_id = coalesce(p_method, payment_method_id),
         receipt_path = coalesce(p_receipt, receipt_path)
   where id = p_settlement;
end $$;

-- ---------------------------------------------------------------------------
-- Storage: two PRIVATE buckets (2 MB cap, images only)
--   payment-qr/<owner uid>/<file>          readable by owner + group-mates
--   payment-proofs/<settlement id>/<file>  readable by payer + receiver only
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qr', 'payment-qr', false, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 4194304, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 4194304,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists payqr_read on storage.objects;
create policy payqr_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-qr' and public.shares_group_with(((storage.foldername(name))[1])::uuid));
drop policy if exists payqr_insert on storage.objects;
create policy payqr_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists payqr_update on storage.objects;
create policy payqr_update on storage.objects for update to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists payqr_delete on storage.objects;
create policy payqr_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists proof_read on storage.objects;
create policy proof_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and exists (
    select 1 from public.settlements s
    where s.id = ((storage.foldername(name))[1])::uuid
      and auth.uid() in (s.from_user, s.to_user)));
drop policy if exists proof_insert on storage.objects;
create policy proof_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and exists (
    select 1 from public.settlements s
    where s.id = ((storage.foldername(name))[1])::uuid
      and s.from_user = auth.uid() and s.status = 'pending'));
drop policy if exists proof_delete on storage.objects;
create policy proof_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and exists (
    select 1 from public.settlements s
    where s.id = ((storage.foldername(name))[1])::uuid
      and s.from_user = auth.uid() and s.status = 'pending'));

grant select, insert, update, delete on public.payment_methods to authenticated;
grant execute on function public.attach_payment_proof(uuid, uuid, text) to authenticated;
grant execute on function public.shares_group_with(uuid) to authenticated;
