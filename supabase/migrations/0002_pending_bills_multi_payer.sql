-- =============================================================================
-- Taya 0002: pending bills, several payers, "covered by"
-- Safe to run on a live database: additive only, existing data is backfilled,
-- and the old save_expense() keeps working until the new app version is live.
-- Run in Supabase: SQL Editor -> New query -> paste -> Run.
-- =============================================================================

-- 1) An expense can now be "pending" (logged, but nobody has paid it yet).
alter table public.expenses
  add column if not exists status text not null default 'paid'
  check (status in ('pending', 'paid'));

-- A pending bill has no payer yet.
alter table public.expenses alter column paid_by drop not null;

-- 2) Several people can pay parts of one bill.
create table if not exists public.expense_payments (
  expense_id      uuid   not null references public.expenses(id) on delete cascade,
  user_id         uuid   not null references public.profiles(id),
  amount_centavos bigint not null check (amount_centavos > 0),
  primary key (expense_id, user_id)
);
create index if not exists expense_payments_user_idx on public.expense_payments(user_id);

-- Backfill: every existing expense had exactly one payer.
insert into public.expense_payments (expense_id, user_id, amount_centavos)
select id, paid_by, amount_centavos from public.expenses
where paid_by is not null
on conflict do nothing;

-- 3) "Covered by": which payer agreed to cover this participant's share.
alter table public.expense_splits
  add column if not exists covered_by uuid references public.profiles(id);

-- 4) Row Level Security: members can read; writes only through the functions below.
alter table public.expense_payments enable row level security;

drop policy if exists payments_read on public.expense_payments;
create policy payments_read on public.expense_payments for select to authenticated
  using (exists (select 1 from public.expenses e
                 where e.id = expense_id and public.is_group_member(e.group_id)));

grant select on public.expense_payments to authenticated;

-- 5) Database-level safety net: payments must add up to the bill.
--    paid bill -> payments sum == amount ; pending bill -> no payments.
create or replace function public.assert_payments_match() returns trigger
language plpgsql as $$
declare eid uuid := coalesce(new.expense_id, old.expense_id);
        st text; amt bigint; paid bigint;
begin
  select status, amount_centavos into st, amt from public.expenses where id = eid;
  if st is null then return null; end if;                       -- expense was deleted
  select coalesce(sum(amount_centavos), 0) into paid from public.expense_payments where expense_id = eid;
  if st = 'pending' and paid <> 0 then
    raise exception 'A pending bill cannot have payments' using errcode = '23514';
  end if;
  if st = 'paid' and paid <> amt then
    raise exception 'Payments (%) do not add up to the bill (%)', paid, amt using errcode = '23514';
  end if;
  return null;
end $$;

drop trigger if exists expense_payments_sum_check on public.expense_payments;
create constraint trigger expense_payments_sum_check
  after insert or update or delete on public.expense_payments
  deferrable initially deferred
  for each row execute function public.assert_payments_match();

-- 6) save_expense_v2: create / edit an expense with status, payers and covers.
--    p_splits:   [{"user_id","share_centavos","covered_by"?}]
--    p_payments: [{"user_id","amount_centavos"}]   (empty when p_status = 'pending')
create or replace function public.save_expense_v2(
  p_expense_id uuid, p_group uuid, p_name text, p_amount bigint, p_category smallint,
  p_date date, p_status text, p_method split_method, p_meta jsonb, p_notes text,
  p_receipt text, p_splits jsonb, p_payments jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  eid uuid; x jsonb; s_total bigint := 0; p_total bigint := 0; n int := 0; np int := 0;
  is_new boolean := p_expense_id is null; main_payer uuid; payer_ids uuid[] := '{}';
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.is_group_member(p_group) then raise exception 'Not a member of this group'; end if;
  if p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_status not in ('pending', 'paid') then raise exception 'Invalid status'; end if;

  -- payments
  for x in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if not exists (select 1 from public.group_members where group_id = p_group and user_id = (x->>'user_id')::uuid) then
      raise exception 'Payer is not in this group';
    end if;
    if (x->>'amount_centavos')::bigint <= 0 then raise exception 'Payment must be positive'; end if;
    p_total := p_total + (x->>'amount_centavos')::bigint;
    np := np + 1;
    payer_ids := payer_ids || (x->>'user_id')::uuid;
  end loop;
  if p_status = 'pending' and np > 0 then raise exception 'A pending bill cannot have payments'; end if;
  if p_status = 'paid' and np = 0 then raise exception 'Someone must have paid, or mark the bill as pending'; end if;
  if p_status = 'paid' and p_total <> p_amount then
    raise exception 'Payments (%) do not add up to the amount (%)', p_total, p_amount;
  end if;

  -- splits
  for x in select * from jsonb_array_elements(p_splits) loop
    if not exists (select 1 from public.group_members where group_id = p_group and user_id = (x->>'user_id')::uuid) then
      raise exception 'Split participant is not in this group';
    end if;
    if x->>'covered_by' is not null then
      if p_status <> 'paid' then raise exception 'Pending bills cannot have covers yet'; end if;
      if not ((x->>'covered_by')::uuid = any(payer_ids)) then raise exception 'Covered by someone who did not pay'; end if;
    end if;
    s_total := s_total + (x->>'share_centavos')::bigint;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'At least one participant is required'; end if;
  if s_total <> p_amount then raise exception 'Splits (%) do not add up to the amount (%)', s_total, p_amount; end if;

  if np > 0 then
    select (v->>'user_id')::uuid into main_payer
    from jsonb_array_elements(p_payments) v order by (v->>'amount_centavos')::bigint desc limit 1;
  end if;

  if is_new then
    insert into public.expenses (group_id,name,amount_centavos,category_id,expense_date,paid_by,status,split_method,split_meta,notes,receipt_path,created_by)
    values (p_group,p_name,p_amount,p_category,p_date,main_payer,p_status,p_method,coalesce(p_meta,'{}'),p_notes,p_receipt,auth.uid())
    returning id into eid;
  else
    update public.expenses set name=p_name, amount_centavos=p_amount, category_id=p_category, expense_date=p_date,
      paid_by=main_payer, status=p_status, split_method=p_method, split_meta=coalesce(p_meta,'{}'), notes=p_notes,
      receipt_path=coalesce(p_receipt, receipt_path), updated_at=now()
    where id = p_expense_id and group_id = p_group
      and (created_by = auth.uid() or public.is_group_admin(p_group))
    returning id into eid;
    if eid is null then raise exception 'Expense not found or not allowed'; end if;
    delete from public.expense_splits   where expense_id = eid;
    delete from public.expense_payments where expense_id = eid;
  end if;

  insert into public.expense_splits (expense_id, user_id, share_centavos, covered_by)
  select eid, (v->>'user_id')::uuid, (v->>'share_centavos')::bigint, nullif(v->>'covered_by','')::uuid
  from jsonb_array_elements(p_splits) v;

  insert into public.expense_payments (expense_id, user_id, amount_centavos)
  select eid, (v->>'user_id')::uuid, (v->>'amount_centavos')::bigint
  from jsonb_array_elements(coalesce(p_payments,'[]'::jsonb)) v;

  insert into public.notifications (user_id, group_id, type, title, body, data)
  select m.user_id, p_group,
         case when is_new then 'expense_added'::notification_type else 'expense_updated'::notification_type end,
         case when is_new then 'Bagong gastos: ' || p_name else 'Na-update ang gastos: ' || p_name end,
         null, jsonb_build_object('expense_id', eid)
  from public.group_members m where m.group_id = p_group and m.user_id <> auth.uid();

  return eid;
end $$;

-- 7) mark_expense_paid: ANY member can record who paid a pending bill.
--    p_covers: [{"user_id","covered_by"}]  (optional)
create or replace function public.mark_expense_paid(p_expense_id uuid, p_payments jsonb, p_covers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e record; x jsonb; total bigint := 0; np int := 0; main_payer uuid; payer_ids uuid[] := '{}';
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into e from public.expenses where id = p_expense_id;
  if e.id is null or not public.is_group_member(e.group_id) then raise exception 'Expense not found or not allowed'; end if;
  if e.status <> 'pending' then raise exception 'This bill is already marked as paid'; end if;

  for x in select * from jsonb_array_elements(p_payments) loop
    if not exists (select 1 from public.group_members where group_id = e.group_id and user_id = (x->>'user_id')::uuid) then
      raise exception 'Payer is not in this group';
    end if;
    if (x->>'amount_centavos')::bigint <= 0 then raise exception 'Payment must be positive'; end if;
    total := total + (x->>'amount_centavos')::bigint; np := np + 1; payer_ids := payer_ids || (x->>'user_id')::uuid;
  end loop;
  if np = 0 then raise exception 'Someone must have paid'; end if;
  if total <> e.amount_centavos then raise exception 'Payments (%) do not add up to the amount (%)', total, e.amount_centavos; end if;

  insert into public.expense_payments (expense_id, user_id, amount_centavos)
  select p_expense_id, (v->>'user_id')::uuid, (v->>'amount_centavos')::bigint from jsonb_array_elements(p_payments) v;

  for x in select * from jsonb_array_elements(coalesce(p_covers, '[]'::jsonb)) loop
    if not ((x->>'covered_by')::uuid = any(payer_ids)) then raise exception 'Covered by someone who did not pay'; end if;
    update public.expense_splits set covered_by = (x->>'covered_by')::uuid
    where expense_id = p_expense_id and user_id = (x->>'user_id')::uuid and user_id <> (x->>'covered_by')::uuid;
  end loop;

  select (v->>'user_id')::uuid into main_payer
  from jsonb_array_elements(p_payments) v order by (v->>'amount_centavos')::bigint desc limit 1;
  update public.expenses set status = 'paid', paid_by = main_payer, updated_at = now() where id = p_expense_id;

  insert into public.notifications (user_id, group_id, type, title, body, data)
  select m.user_id, e.group_id, 'expense_updated'::notification_type, 'Na-update ang gastos: ' || e.name, null,
         jsonb_build_object('expense_id', p_expense_id)
  from public.group_members m where m.group_id = e.group_id and m.user_id <> auth.uid();
end $$;

grant execute on function public.save_expense_v2(uuid,uuid,text,bigint,smallint,date,text,split_method,jsonb,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.mark_expense_paid(uuid,jsonb,jsonb) to authenticated;
