-- =============================================================================
-- Taya 0007: expense + balance integrity
-- Run AFTER 0002 and 0006, in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run. No expense, share or payment amount is changed or deleted.
-- To see whether any old records are inconsistent, run supabase/audit.sql.
-- =============================================================================

begin;

-- 1) Paid bills written by the old save_expense() have a payer but no payment row. The app already
--    reads them as "paid_by paid it all"; the database (leave / archive / delete checks) did not.
insert into public.expense_payments (expense_id, user_id, amount_centavos)
select e.id, e.paid_by, e.amount_centavos from public.expenses e
where e.status = 'paid' and e.paid_by is not null
  and not exists (select 1 from public.expense_payments p where p.expense_id = e.id)
on conflict do nothing;

-- 2) All expense writes go through the checked functions. The old function wrote no payment rows,
--    and direct table writes could store a bill with no shares or a "pending" bill with payments.
revoke execute on function public.save_expense(uuid,uuid,text,bigint,smallint,date,uuid,split_method,jsonb,text,text,jsonb)
  from public, anon, authenticated;
drop policy if exists expenses_insert on public.expenses;
drop policy if exists expenses_update on public.expenses;
drop policy if exists splits_write on public.expense_splits;
-- (read and delete policies are unchanged)

-- 3) At commit time every written expense must add up, whatever wrote it.
create or replace function public.assert_expense_consistent() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record; shares bigint; paid bigint;
begin
  select status, amount_centavos into e from public.expenses where id = new.id;
  if not found then return null; end if;
  select coalesce(sum(share_centavos), 0) into shares from public.expense_splits where expense_id = new.id;
  select coalesce(sum(amount_centavos), 0) into paid from public.expense_payments where expense_id = new.id;
  if shares <> e.amount_centavos then
    raise exception 'Splits (%) do not add up to expense amount (%)', shares, e.amount_centavos using errcode = '23514';
  end if;
  if paid <> (case when e.status = 'paid' then e.amount_centavos else 0 end) then
    raise exception 'Payments (%) do not add up to the bill (%)', paid, e.amount_centavos using errcode = '23514';
  end if;
  return null;
end $$;
drop trigger if exists expense_consistency_check on public.expenses;
create constraint trigger expense_consistency_check
  after insert or update of amount_centavos, status on public.expenses
  deferrable initially deferred
  for each row execute function public.assert_expense_consistent();

-- 4) Someone who left was settled to zero. Editing or deleting a paid bill they were part of would
--    give them a balance again that nobody can settle.
create or replace function public.expenses_guard_former_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- group being deleted: its expenses cascade, nothing to protect
  if old.status = 'paid' and exists (select 1 from public.groups where id = old.group_id) and exists (
       select 1 from (
         select user_id from public.expense_splits where expense_id = old.id
         union select user_id from public.expense_payments where expense_id = old.id) u
       where not exists (select 1 from public.group_members m where m.group_id = old.group_id and m.user_id = u.user_id))
  then
    raise exception 'FORMER_MEMBER: someone in this expense has left the group';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists expenses_former_member_guard on public.expenses;
create trigger expenses_former_member_guard before update or delete on public.expenses
  for each row execute function public.expenses_guard_former_member();

-- 5) Payments between members: both must be in the group, and only one open claim per pair
--    (two quick taps used to create two, and confirming both counted the money twice).
create or replace function public.settlements_guard_members() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.group_members
      where group_id = new.group_id and user_id in (new.from_user, new.to_user)) <> 2 then
    raise exception 'Both people must be members of this group';
  end if;
  return new;
end $$;
drop trigger if exists settlements_members_guard on public.settlements;
create trigger settlements_members_guard before insert on public.settlements
  for each row execute function public.settlements_guard_members();

do $$
begin
  if exists (select 1 from public.settlements where status = 'pending'
             group by group_id, from_user, to_user having count(*) > 1) then
    raise warning 'Duplicate pending payments exist. Confirm one and reject the others, then run 0007 again.';
  else
    create unique index if not exists settlements_one_pending
      on public.settlements (group_id, from_user, to_user) where status = 'pending';
  end if;
end $$;

-- 6) mark_expense_paid: same as 0002, but locks the bill first.
create or replace function public.mark_expense_paid(p_expense_id uuid, p_payments jsonb, p_covers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e record; x jsonb; total bigint := 0; np int := 0; main_payer uuid; payer_ids uuid[] := '{}';
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into e from public.expenses where id = p_expense_id for update; -- two taps can't both pay it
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

commit;
