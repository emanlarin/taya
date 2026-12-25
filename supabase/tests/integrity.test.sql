-- Database tests (run with: npm run test:db). Any failed check aborts with an error.
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\o /dev/null

create function public.t_fails(sql text, expected text, label text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    set constraints all immediate;  -- fire deferred triggers now
  exception when others then
    set constraints all deferred;
    if sqlerrm ilike '%' || expected || '%' then raise notice 'ok - %', label; return; end if;
    raise exception 'FAIL - %: wrong error: %', label, sqlerrm;
  end;
  raise exception 'FAIL - %: statement was allowed', label;
end $$;
create function public.t_ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL - %', label; end if;
  raise notice 'ok - %', label;
end $$;
grant execute on function public.t_fails(text, text, text), public.t_ok(boolean, text) to authenticated;

select t_ok((select amount_centavos = 301 and user_id = '11111111-0000-0000-0000-000000000001'
             from expense_payments where expense_id = '33333333-0000-0000-0000-000000000001'), 'legacy bill gets its missing payment row');
select t_ok((select string_agg(share_centavos::text, ',' order by user_id) = '151,150' from expense_splits
             where expense_id = '33333333-0000-0000-0000-000000000001'), 'legacy shares are untouched');

insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-00000000000a','a@x'), ('00000000-0000-0000-0000-00000000000b','b@x'),
 ('00000000-0000-0000-0000-00000000000c','c@x'), ('00000000-0000-0000-0000-00000000000d','outsider@x');
\set a 00000000-0000-0000-0000-00000000000a
\set b 00000000-0000-0000-0000-00000000000b
\set c 00000000-0000-0000-0000-00000000000c
\set d 00000000-0000-0000-0000-00000000000d

select set_config('test.uid', :'a', false);
set role authenticated;
select create_group('G', null, null) as gid \gset
select invite_code as code from groups where id = :'gid' \gset
select set_config('test.uid', :'b', false);
select join_group_by_code(:'code');
select set_config('test.uid', :'c', false);
select join_group_by_code(:'code');
select set_config('test.uid', :'a', false);
-- helpers to build payloads
select format('[{"user_id":"%s","share_centavos":34},{"user_id":"%s","share_centavos":33},{"user_id":"%s","share_centavos":33}]', :'a', :'b', :'c') as abc \gset
select format('[{"user_id":"%s","amount_centavos":100}]', :'a') as a_paid \gset

select save_expense_v2(null, :'gid', 'Lunch', 100, null, current_date, 'paid', 'equal', '{}', null, null, :'abc', :'a_paid') as lunch \gset
select t_ok((select sum(share_centavos) = 100 from expense_splits where expense_id = :'lunch'), 'create: shares add up');

select t_fails(format($q$select save_expense_v2(null,%L,'bad',101,null,current_date,'paid','equal','{}',null,null,%L,%L)$q$, :'gid', :'abc', :'a_paid'),
               'do not add up', 'reject shares/payments that miss the total');

-- edit: amounts and balances are replaced, not added twice
select save_expense_v2(:'lunch', :'gid', 'Lunch', 200, null, current_date, 'paid', 'equal', '{}', null, null,
  format('[{"user_id":"%s","share_centavos":100},{"user_id":"%s","share_centavos":100}]', :'a', :'b')::jsonb,
  format('[{"user_id":"%s","amount_centavos":200}]', :'b')::jsonb);
select t_ok((select count(*) = 2 and sum(share_centavos) = 200 from expense_splits where expense_id = :'lunch'), 'edit: old shares are gone');
select t_ok((select count(*) = 1 and sum(amount_centavos) = 200 from expense_payments where expense_id = :'lunch'), 'edit: old payer is gone');
reset role;
select t_ok((select coalesce(sum(net), 0) = 0 and bool_and(net = case user_id when :'a' then -100 when :'b' then 100 end)
             from group_net(:'gid') where net <> 0), 'edit: database balances match the edited bill');
set role authenticated;

-- direct writes and the old function are closed
select t_fails(format($q$insert into expenses(group_id,name,amount_centavos,split_method,created_by) values (%L,'x',5,'equal',%L)$q$, :'gid', :'a'),
               'row-level security', 'no direct expense insert');
update expenses set status = 'pending' where id = :'lunch';
select t_ok((select status = 'paid' from expenses where id = :'lunch'), 'no direct expense update');
update expense_splits set share_centavos = 1 where expense_id = :'lunch';
select t_ok((select sum(share_centavos) = 200 from expense_splits where expense_id = :'lunch'), 'no direct share update');
select t_fails(format($q$select save_expense(null,%L,'old',5,null,current_date,%L,'equal','{}',null,null,'[]')$q$, :'gid', :'a'),
               'permission denied', 'old save_expense is closed');
reset role;
select t_fails(format($q$update expenses set status='pending' where id=%L$q$, :'lunch'), 'do not add up', 'trigger rejects pending bill with payments');
set role authenticated;

-- RLS: outsiders see and change nothing
select set_config('test.uid', :'d', false);
select t_ok((select count(*) = 0 from expenses) and (select count(*) = 0 from expense_splits) and (select count(*) = 0 from expense_payments), 'outsider reads nothing');
delete from expenses where id = :'lunch';
select t_fails(format($q$select save_expense_v2(%L,%L,'x',100,null,current_date,'paid','equal','{}',null,null,%L,%L)$q$, :'lunch', :'gid', :'abc', :'a_paid'),
               'Not a member', 'outsider cannot save');
select set_config('test.uid', :'c', false);
select t_ok((select count(*) = 1 from expenses where id = :'lunch'), 'outsider delete had no effect');
delete from expenses where id = :'lunch';
select t_ok((select count(*) = 1 from expenses where id = :'lunch'), 'non-creator member cannot delete');

-- payment claims
select set_config('test.uid', :'a', false);
select format($q$insert into settlements(group_id,from_user,to_user,amount_centavos,created_by) values (%L,%L,%L,100,%L)$q$, :'gid', :'a', :'b', :'a') as claim \gset
:claim;
select t_fails(:'claim', 'settlements_one_pending', 'only one open claim per pair');
select t_fails(format($q$insert into settlements(group_id,from_user,to_user,amount_centavos,created_by) values (%L,%L,%L,100,%L)$q$, :'gid', :'a', :'d', :'a'),
               'members of this group', 'no payment to an outsider');
select set_config('test.uid', :'b', false);
update settlements set status = 'confirmed' where group_id = :'gid';
reset role;
select t_ok((select coalesce(bool_and(net = 0), true) from group_net(:'gid')), 'confirmed payment settles the balance');
set role authenticated;

-- pending bill -> paid once
select set_config('test.uid', :'a', false);
select save_expense_v2(null, :'gid', 'Wifi', 100, null, current_date, 'pending', 'equal', '{}', null, null, :'abc', '[]') as wifi \gset
select mark_expense_paid(:'wifi', :'a_paid', '[]');
select t_ok((select status = 'paid' from expenses where id = :'wifi'), 'pending bill marked paid');
select t_fails(format($q$select mark_expense_paid(%L,%L,'[]')$q$, :'wifi', :'a_paid'), 'already marked', 'cannot be paid twice');

-- a member who left stays settled
select save_expense_v2(null, :'gid', 'Taxi', 50, null, current_date, 'paid', 'equal', '{}', null, null,
  format('[{"user_id":"%s","share_centavos":50}]', :'c')::jsonb, format('[{"user_id":"%s","amount_centavos":50}]', :'c')::jsonb) as taxi \gset
select set_config('test.uid', :'b', false);
-- c settles the Wifi share, then leaves
select set_config('test.uid', :'c', false);
insert into settlements(group_id,from_user,to_user,amount_centavos,created_by) values (:'gid', :'c', :'a', 33, :'c');
select set_config('test.uid', :'a', false);
update settlements set status = 'confirmed' where group_id = :'gid' and status = 'pending';
select set_config('test.uid', :'c', false);
delete from group_members where group_id = :'gid' and user_id = :'c';
select set_config('test.uid', :'a', false);

select t_ok((select count(*) = 0 from group_members where group_id = :'gid' and user_id = :'c'), 'settled member can leave');
select t_fails(format($q$delete from expenses where id=%L$q$, :'wifi'), 'FORMER_MEMBER', 'cannot delete a bill with a former member');
select t_fails(format($q$select save_expense_v2(%L,%L,'Wifi',100,null,current_date,'paid','equal','{}',null,null,%L,%L)$q$, :'wifi', :'gid',
  format('[{"user_id":"%s","share_centavos":100}]', :'a')::jsonb, :'a_paid'), 'FORMER_MEMBER', 'cannot edit them out of a bill');
delete from expenses where id = :'lunch';
select t_ok((select count(*) = 0 from expenses where id = :'lunch') and (select count(*) = 0 from expense_splits where expense_id = :'lunch'), 'other bills still delete cleanly');

-- deleting the whole group still works
select archive_group(:'gid', true);
select delete_group(:'gid', 'G', true);
select t_ok((select count(*) = 0 from groups where id = :'gid'), 'group delete still works');
-- 0009: web push subscriptions
reset role;
set client_min_messages = notice;
set role authenticated;
select set_config('test.uid', :'a', false);
select save_push_subscription('https://fcm.googleapis.com/fcm/send/device1', repeat('k', 87), repeat('s', 22));
select t_ok((select count(*) = 1 from push_subscriptions), 'push: own device saved');
select t_fails($q$select save_push_subscription('https://evil.example.com/x', repeat('k',87), repeat('s',22))$q$, 'check constraint', 'push: only real push services');
select t_fails($q$select save_push_subscription('https://fcm.googleapis.com.evil.com/x', repeat('k',87), repeat('s',22))$q$, 'check constraint', 'push: look-alike host refused');
select t_fails(format($q$insert into push_subscriptions(user_id,endpoint,p256dh,auth) values (%L,'https://web.push.apple.com/x',repeat('k',87),repeat('s',22))$q$, :'b'), 'permission denied', 'push: no direct inserts');
select set_config('test.uid', :'b', false);
select t_ok((select count(*) = 0 from push_subscriptions), 'push: others cannot read your devices');
select save_push_subscription('https://fcm.googleapis.com/fcm/send/device1', repeat('k', 87), repeat('s', 22));
select set_config('test.uid', :'a', false);
select t_ok((select count(*) = 0 from push_subscriptions), 'push: a shared device moves to the new account');
select set_config('test.uid', :'b', false);
-- a notification must still be created when sending is not set up
select set_config('test.uid', :'a', false);
select create_group('Push', null, null) as pgid \gset
select invite_code as pcode from groups where id = :'pgid' \gset
select set_config('test.uid', :'b', false);
select join_group_by_code(:'pcode');
select set_config('test.uid', :'a', false);
select format('[{"user_id":"%s","share_centavos":50},{"user_id":"%s","share_centavos":50}]', :'a', :'b') as ab \gset
-- stand-ins for Supabase Vault and pg_net, to see what the trigger would send
reset role;
create schema if not exists vault; create schema if not exists net;
create table vault.decrypted_secrets(name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('taya_push_url','https://example/functions/v1/send-push'), ('taya_push_secret','s3cret');
create table net.calls(url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $f$ insert into net.calls values (url, body, headers); select 1::bigint $f$;
set role authenticated;
select save_expense_v2(null, :'pgid', 'Push check', 100, null, current_date, 'paid', 'equal', '{}', null, null, :'ab', :'a_paid');
select set_config('test.uid', :'b', false);
select t_ok((select count(*) > 0 from notifications where user_id = :'b'), 'push: saving still works and notifies');
reset role;
select t_ok((select count(*) = 1 and bool_and(headers->>'x-taya-push-secret' = 's3cret') and bool_and(body ? 'id') from net.calls), 'push: one send per notification, only for people with a device');
create function vault.create_secret(s text, n text) returns void language sql as $f$ insert into vault.decrypted_secrets values (n, s) $f$;
select push_store_keys('pub1', 'priv1');
select push_store_keys('pub2', 'priv2');
select t_ok(push_config()->>'taya_vapid_public' = 'pub1' and push_config()->>'taya_vapid_private' = 'priv1', 'push: keys are made once and never replaced');
set role authenticated;
select t_fails('select push_config()', 'permission denied', 'push: signed-in users cannot read the keys');
select t_fails($q$select push_store_keys('x', 'y')$q$, 'permission denied', 'push: signed-in users cannot write the keys');
set role anon;
select t_fails('select push_config()', 'permission denied', 'push: visitors cannot read the keys');
reset role;
drop schema vault cascade; drop schema net cascade;
reset role;

\o
\echo All database tests passed.

-- ---------------------------------------------------------------- 0008 notifications
reset role;
delete from notifications;
set role authenticated;
select set_config('test.uid', :'a', false);
select create_group('Barkada Trip', null, null) as ng \gset
select invite_code as ncode from groups where id = :'ng' \gset
select set_config('test.uid', :'b', false);
select join_group_by_code(:'ncode');
select set_config('test.uid', :'c', false);
select join_group_by_code(:'ncode');
insert into notification_preferences (user_id, only_involved) values (:'c', true);
select t_fails(format($q$insert into notification_preferences (user_id) values (%L)$q$, :'b'), 'row-level security', 'cannot set someone else''s preferences');
select set_config('test.uid', :'a', false);
select save_expense_v2(null, :'ng', 'Dinner', 100000, null, current_date, 'paid', 'equal', '{}', null, null,
  format('[{"user_id":"%s","share_centavos":50000},{"user_id":"%s","share_centavos":50000}]', :'a', :'b')::jsonb,
  format('[{"user_id":"%s","amount_centavos":100000}]', :'a')::jsonb) as dinner \gset
reset role;
select t_ok((select title = 'May bagong ambagan sa Barkada Trip!' and body like '%added “Dinner” (₱1,000.00). Share mo: ₱500.00.%'
             from notifications where user_id = :'b' and type::text = 'expense_added'), 'new expense: group, amount and share in the message');
select t_ok((select count(*) = 0 from notifications where user_id = :'c'), 'only-involved preference skips expenses you are not in');
select t_ok((select count(*) = 0 from notifications where user_id = :'a'), 'the person who acted is not notified');
set role authenticated;
select save_expense_v2(:'dinner', :'ng', 'Dinner', 100000, null, current_date, 'paid', 'equal', '{}', null, null,
  format('[{"user_id":"%s","share_centavos":50000},{"user_id":"%s","share_centavos":50000}]', :'a', :'b')::jsonb,
  format('[{"user_id":"%s","amount_centavos":100000}]', :'a')::jsonb);
select save_expense_v2(:'dinner', :'ng', 'Dinner out', 100000, null, current_date, 'paid', 'equal', '{}', null, null,
  format('[{"user_id":"%s","share_centavos":50000},{"user_id":"%s","share_centavos":50000}]', :'a', :'b')::jsonb,
  format('[{"user_id":"%s","amount_centavos":100000}]', :'a')::jsonb);
reset role;
select t_ok((select count(*) = 1 and bool_and(body like '%Dinner out%') from notifications where user_id = :'b' and type::text = 'expense_updated'),
            'repeated edits collapse into one notification');
set role authenticated;
select set_config('test.uid', :'b', false);
insert into settlements (group_id, from_user, to_user, amount_centavos, created_by) values (:'ng', :'b', :'a', 50000, :'b');
select set_config('test.uid', :'a', false);
update settlements set status = 'confirmed' where group_id = :'ng';
delete from expenses where id = :'dinner';
reset role;
select t_ok((select title like 'Na-settle na raw ni %' and body like '₱500.00 sa Barkada Trip%' from notifications where user_id = :'a' and type::text = 'payment_marked'), 'payment marked wording');
select t_ok((select title like 'Ayos! Na-confirm ni %' from notifications where user_id = :'b' and type::text = 'payment_confirmed'), 'payment confirmed wording');
select t_ok((select body like '%deleted “Dinner out” (₱1,000.00). Share mo dati: ₱500.00.' from notifications where user_id = :'b' and type::text = 'expense_deleted'), 'deleting an expense notifies the group');
select t_ok((select count(*) = 0 from notifications where user_id = :'c' and type::text = 'expense_deleted'), 'delete alert also respects only-involved');
set role authenticated;
select set_config('test.uid', :'d', false);
select t_ok((select count(*) = 0 from notifications), 'outsider sees no notifications');
select t_ok((select count(*) = 0 from notification_preferences), 'outsider sees no preferences');
reset role;
