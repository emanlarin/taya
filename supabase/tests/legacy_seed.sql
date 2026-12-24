-- Data as it can exist BEFORE migration 0007 (inserted by run.sh just before it).
insert into auth.users(id, email) values ('11111111-0000-0000-0000-000000000001', 'old@x'), ('11111111-0000-0000-0000-000000000002', 'old2@x');
insert into public.groups(id, name, created_by) values ('22222222-0000-0000-0000-000000000001', 'Legacy', '11111111-0000-0000-0000-000000000001');
insert into public.group_members(group_id, user_id, role) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'owner'),
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'member');
-- an expense saved by the old function: payer column set, no payment row
begin;
insert into public.expenses(id, group_id, name, amount_centavos, paid_by, split_method, created_by)
values ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'old v1', 301,
        '11111111-0000-0000-0000-000000000001', 'equal', '11111111-0000-0000-0000-000000000001');
insert into public.expense_splits(expense_id, user_id, share_centavos) values
  ('33333333-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 151),
  ('33333333-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 150);
commit;
