-- ===========================================================================
-- 0006: Group management (archive / restore / delete / leave) with safeguards
-- Needs 0001 + 0002. Safe to re-run.
--
-- Rules enforced IN THE DATABASE (the UI only mirrors them):
--  * Only the owner can archive, restore, delete or transfer a group.
--  * Archived groups are read-only for expenses (no add / edit / delete);
--    settling up (payments) still works so balances can be cleared.
--  * Deleting a group that has expenses or payments requires archiving first, typing the
--    group name, and having no payments waiting for confirmation. Unsettled balances need an
--    explicit "force". A permanent audit entry (with totals) is kept after deletion.
--  * A member can leave / be removed only when their balance is settled and nothing of theirs
--    is pending. The owner must transfer ownership first.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Audit log (no FK to groups on purpose: it must survive a group deletion)
-- ---------------------------------------------------------------------------
create table if not exists public.group_audit_log (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null,
  group_name text,
  actor      uuid references public.profiles(id) on delete set null,
  action     text not null check (action in ('archived','restored','deleted','member_left','member_removed','ownership_transferred')),
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists group_audit_group_idx on public.group_audit_log(group_id, created_at desc);
alter table public.group_audit_log enable row level security;
drop policy if exists audit_read on public.group_audit_log;
create policy audit_read on public.group_audit_log for select to authenticated
  using (actor = auth.uid() or public.is_group_member(group_id));
-- no insert/update/delete policies: written only by the security-definer functions below
grant select on public.group_audit_log to authenticated;

-- ---------------------------------------------------------------------------
-- Net balances per member (positive = is owed). Same rules as the app: only PAID bills count,
-- confirmed payments move money, pending claims do not.
-- ---------------------------------------------------------------------------
create or replace function public.group_net(p_group uuid)
returns table (user_id uuid, net bigint)
language sql stable security definer set search_path = public as $$
  with paid as (
    select ep.user_id as u, sum(ep.amount_centavos) a
    from public.expense_payments ep join public.expenses e on e.id = ep.expense_id
    where e.group_id = p_group and e.status = 'paid' group by 1),
  owe as (
    select s.user_id as u, sum(s.share_centavos) a
    from public.expense_splits s join public.expenses e on e.id = s.expense_id
    where e.group_id = p_group and e.status = 'paid' group by 1),
  sf as (select from_user as u, sum(amount_centavos) a from public.settlements where group_id = p_group and status = 'confirmed' group by 1),
  st as (select to_user as u, sum(amount_centavos) a from public.settlements where group_id = p_group and status = 'confirmed' group by 1),
  users as (select u from paid union select u from owe union select u from sf union select u from st)
  select users.u,
         (coalesce(paid.a,0) - coalesce(owe.a,0) + coalesce(sf.a,0) - coalesce(st.a,0))::bigint
  from users
  left join paid on paid.u = users.u left join owe on owe.u = users.u
  left join sf on sf.u = users.u left join st on st.u = users.u;
$$;
revoke execute on function public.group_net(uuid) from public, anon, authenticated;

-- What the UI shows in warnings. Members only.
create or replace function public.group_balance_info(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare owed bigint; pend int; bills int; recs boolean;
begin
  if not public.is_group_member(p_group) then raise exception 'Not a member'; end if;
  select coalesce(sum(net) filter (where net > 0), 0) into owed from public.group_net(p_group);
  select count(*) into pend from public.settlements where group_id = p_group and status = 'pending';
  select count(*) into bills from public.expenses where group_id = p_group and status = 'pending';
  select exists (select 1 from public.expenses where group_id = p_group)
      or exists (select 1 from public.settlements where group_id = p_group) into recs;
  return jsonb_build_object('owed_centavos', owed, 'unsettled', owed > 0, 'pending_claims', pend,
                            'pending_bills', bills, 'has_records', recs);
end $$;

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
-- 1) only the owner can change archived_at (blocks admins who could update the row directly)
create or replace function public.groups_guard_archive() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.archived_at is distinct from old.archived_at and not exists (
       select 1 from public.group_members where group_id = old.id and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can archive or restore a group';
  end if;
  return new;
end $$;
drop trigger if exists groups_archive_guard on public.groups;
create trigger groups_archive_guard before update on public.groups
  for each row execute function public.groups_guard_archive();

-- 2) archived groups are read-only for expenses. (When the whole group is being deleted the parent row is
--    already gone, so the cascade is not blocked.)
create or replace function public.expenses_guard_archived() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.groups where id = coalesce(new.group_id, old.group_id) and archived_at is not null) then
    raise exception 'ARCHIVED: this group is archived. Restore it to change expenses.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists expenses_archived_guard on public.expenses;
create trigger expenses_archived_guard before insert or update or delete on public.expenses
  for each row execute function public.expenses_guard_archived();

-- 3) leaving / removal keeps the books consistent
create or replace function public.members_guard_leave() returns trigger
language plpgsql security definer set search_path = public as $$
declare gname text;
begin
  select name into gname from public.groups where id = old.group_id;
  if gname is null then return old; end if; -- the group itself is being deleted

  if old.role = 'owner' then
    raise exception 'OWNER: the owner can''t leave. Transfer ownership first.';
  end if;
  if exists (select 1 from public.group_net(old.group_id) n where n.user_id = old.user_id and n.net <> 0) then
    raise exception 'BALANCE: this member still has an unsettled balance.';
  end if;
  if exists (select 1 from public.settlements where group_id = old.group_id and status = 'pending'
             and old.user_id in (from_user, to_user)) then
    raise exception 'PENDING: a payment involving this member is waiting for confirmation.';
  end if;
  if exists (select 1 from public.expenses e join public.expense_splits s on s.expense_id = e.id
             where e.group_id = old.group_id and e.status = 'pending' and s.user_id = old.user_id) then
    raise exception 'BILL: this member is part of a bill that hasn''t been paid yet.';
  end if;

  insert into public.group_audit_log (group_id, group_name, actor, action, details)
  values (old.group_id, gname, auth.uid(),
          case when old.user_id = auth.uid() then 'member_left' else 'member_removed' end,
          jsonb_build_object('user_id', old.user_id));
  return old;
end $$;
drop trigger if exists members_leave_guard on public.group_members;
create trigger members_leave_guard before delete on public.group_members
  for each row execute function public.members_guard_leave();

-- 4) deleting a group is only possible through delete_group() (safeguards + audit)
drop policy if exists groups_delete on public.groups;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.archive_group(p_group uuid, p_force boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare g public.groups; info jsonb;
begin
  select * into g from public.groups where id = p_group;
  if not found or not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can archive this group';
  end if;
  if g.archived_at is not null then raise exception 'ALREADY: this group is already archived'; end if;
  info := public.group_balance_info(p_group);
  if ((info->>'unsettled')::boolean or (info->>'pending_claims')::int > 0 or (info->>'pending_bills')::int > 0) and not p_force then
    raise exception 'OUTSTANDING: there are unsettled balances';
  end if;
  update public.groups set archived_at = now() where id = p_group;
  insert into public.group_audit_log (group_id, group_name, actor, action, details)
  values (p_group, g.name, auth.uid(), 'archived', info);
end $$;

create or replace function public.restore_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where id = p_group;
  if not found or not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can restore this group';
  end if;
  update public.groups set archived_at = null where id = p_group;
  insert into public.group_audit_log (group_id, group_name, actor, action) values (p_group, g.name, auth.uid(), 'restored');
end $$;

create or replace function public.delete_group(p_group uuid, p_name text, p_force boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare g public.groups; info jsonb; snap jsonb;
begin
  select * into g from public.groups where id = p_group;
  if not found or not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can delete this group';
  end if;
  if lower(btrim(coalesce(p_name, ''))) <> lower(btrim(g.name)) then raise exception 'NAME_MISMATCH: type the group name to confirm'; end if;
  info := public.group_balance_info(p_group);
  if (info->>'has_records')::boolean and g.archived_at is null then raise exception 'ARCHIVE_FIRST: archive the group before deleting it'; end if;
  if (info->>'pending_claims')::int > 0 then raise exception 'PENDING_CLAIMS: some payments are still waiting for confirmation'; end if;
  if ((info->>'unsettled')::boolean or (info->>'pending_bills')::int > 0) and not p_force then
    raise exception 'OUTSTANDING: there are unsettled balances';
  end if;

  -- permanent snapshot of what was removed
  select jsonb_build_object(
      'members',        (select count(*) from public.group_members where group_id = p_group),
      'expenses',       (select count(*) from public.expenses where group_id = p_group),
      'expenses_total_centavos', (select coalesce(sum(amount_centavos),0) from public.expenses where group_id = p_group),
      'payments',       (select count(*) from public.settlements where group_id = p_group),
      'payments_confirmed_centavos', (select coalesce(sum(amount_centavos),0) from public.settlements where group_id = p_group and status = 'confirmed'),
      'created_at',     g.created_at, 'archived_at', g.archived_at, 'forced', p_force) || info
    into snap;
  insert into public.group_audit_log (group_id, group_name, actor, action, details)
  values (p_group, g.name, auth.uid(), 'deleted', snap);
  delete from public.groups where id = p_group;
end $$;

create or replace function public.transfer_group_ownership(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare gname text;
begin
  select name into gname from public.groups where id = p_group;
  if gname is null or not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can transfer ownership';
  end if;
  if p_user = auth.uid() or not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user) then
    raise exception 'Pick another member of this group';
  end if;
  update public.group_members set role = 'admin' where group_id = p_group and user_id = auth.uid();
  update public.group_members set role = 'owner' where group_id = p_group and user_id = p_user;
  insert into public.group_audit_log (group_id, group_name, actor, action, details)
  values (p_group, gname, auth.uid(), 'ownership_transferred', jsonb_build_object('to', p_user));
end $$;

grant execute on function public.group_balance_info(uuid) to authenticated;
grant execute on function public.archive_group(uuid, boolean) to authenticated;
grant execute on function public.restore_group(uuid) to authenticated;
grant execute on function public.delete_group(uuid, text, boolean) to authenticated;
grant execute on function public.transfer_group_ownership(uuid, uuid) to authenticated;
