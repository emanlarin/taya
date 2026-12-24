-- READ-ONLY health check. Paste into the Supabase SQL Editor. Every query should return no rows.

-- 1) Expenses whose shares or payments don't add up to the total
select e.id, e.group_id, e.name, e.status, e.amount_centavos,
       (select coalesce(sum(share_centavos), 0) from public.expense_splits s where s.expense_id = e.id) as shares,
       (select coalesce(sum(amount_centavos), 0) from public.expense_payments p where p.expense_id = e.id) as payments
from public.expenses e
where e.amount_centavos <> (select coalesce(sum(share_centavos), 0) from public.expense_splits s where s.expense_id = e.id)
   or (case when e.status = 'paid' then e.amount_centavos else 0 end)
      <> (select coalesce(sum(amount_centavos), 0) from public.expense_payments p where p.expense_id = e.id);

-- 2) Duplicate payment claims still waiting
select group_id, from_user, to_user, count(*) from public.settlements
where status = 'pending' group by 1, 2, 3 having count(*) > 1;

-- 3) Possible duplicates that were both confirmed (check with the two people before doing anything)
select a.group_id, a.from_user, a.to_user, a.amount_centavos, a.id, b.id
from public.settlements a join public.settlements b
  on a.group_id = b.group_id and a.from_user = b.from_user and a.to_user = b.to_user
 and a.amount_centavos = b.amount_centavos and a.id < b.id
 and abs(extract(epoch from a.created_at - b.created_at)) < 60
where a.status = 'confirmed' and b.status = 'confirmed';

-- 4) People who left a group but still have money in it (they can rejoin with the invite code to settle)
select e.group_id, u.user_id, e.name as expense
from public.expenses e
join (select expense_id, user_id from public.expense_splits
      union select expense_id, user_id from public.expense_payments) u on u.expense_id = e.id
where e.status = 'paid'
  and not exists (select 1 from public.group_members m where m.group_id = e.group_id and m.user_id = u.user_id)
  and (select coalesce(sum(n.net), 0) from public.group_net(e.group_id) n where n.user_id = u.user_id) <> 0;

-- 5) Per-night bills that charged someone who was not on the guest list
select e.id, e.group_id, e.name, s.user_id, s.share_centavos
from public.expenses e join public.expense_splits s on s.expense_id = e.id
where e.split_method = 'accommodation'
  and not (e.split_meta->'stays') @> jsonb_build_array(jsonb_build_object('userId', s.user_id));
