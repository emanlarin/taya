-- ===========================================================================
-- 0004: Favorites (groups + expenses) and a simpler set of 6 categories
-- Additive for favorites; categories are renamed/merged in place (ids kept).
-- Safe to re-run.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Favorites: private to each user, synced across devices
-- ---------------------------------------------------------------------------
create table if not exists public.favorites (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('group','expense')),
  target_id  uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target_id)
);
create index if not exists favorites_user_idx on public.favorites(user_id, created_at desc);
alter table public.favorites enable row level security;

drop policy if exists fav_read on public.favorites;
create policy fav_read on public.favorites for select to authenticated using (user_id = auth.uid());
drop policy if exists fav_delete on public.favorites;
create policy fav_delete on public.favorites for delete to authenticated using (user_id = auth.uid());
-- You can only favorite things you can actually see (member of the group).
drop policy if exists fav_insert on public.favorites;
create policy fav_insert on public.favorites for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      (kind = 'group' and public.is_group_member(target_id))
      or (kind = 'expense' and exists (
            select 1 from public.expenses e where e.id = target_id and public.is_group_member(e.group_id)))
    )
  );

-- No dangling favorites when the thing is deleted
create or replace function public.favorites_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.favorites where target_id = old.id and kind = tg_argv[0];
  return old;
end $$;
drop trigger if exists groups_fav_cleanup on public.groups;
create trigger groups_fav_cleanup after delete on public.groups
  for each row execute function public.favorites_cleanup('group');
drop trigger if exists expenses_fav_cleanup on public.expenses;
create trigger expenses_fav_cleanup after delete on public.expenses
  for each row execute function public.favorites_cleanup('expense');

grant select, insert, delete on public.favorites to authenticated;

-- ---------------------------------------------------------------------------
-- Categories: Food, Accommodation, Transportation, Groceries, Entertainment, Others
-- Existing groups/expenses are moved to the closest new category.
-- ---------------------------------------------------------------------------
do $$
declare others_id smallint;
begin
  select id into others_id from public.categories where slug = 'others';
  if others_id is null then
    insert into public.categories (slug,label,emoji,kind) values ('others','Others','✨','both') returning id into others_id;
  end if;

  -- renames (ids stay, so nothing needs re-pointing)
  update public.categories set slug='food',          label='Food',           emoji='🍽️', kind='both' where slug='dining';
  update public.categories set                       label='Accommodation',  emoji='🏠', kind='both' where slug='accommodation';
  update public.categories set slug='transportation',label='Transportation', emoji='🚗', kind='both' where slug='transport';
  update public.categories set                       label='Groceries',      emoji='🛒', kind='both' where slug='groceries';
  update public.categories set slug='entertainment', label='Entertainment',  emoji='🎬', kind='both' where slug='events';
  update public.categories set                       label='Others',         emoji='✨', kind='both' where slug='others';

  -- retire the rest: move their items to Others, then delete
  update public.groups   set category_id = others_id where category_id in (select id from public.categories where slug in ('travel','household'));
  update public.expenses set category_id = others_id where category_id in (select id from public.categories where slug in ('travel','household'));
  delete from public.categories where slug in ('travel','household');

  -- make sure each of the six exists (fresh databases / partial states)
  insert into public.categories (slug,label,emoji,kind)
  select v.slug, v.label, v.emoji, 'both'
  from (values ('food','Food','🍽️'),('accommodation','Accommodation','🏠'),('transportation','Transportation','🚗'),
               ('groceries','Groceries','🛒'),('entertainment','Entertainment','🎬'),('others','Others','✨')) as v(slug,label,emoji)
  where not exists (select 1 from public.categories c where c.slug = v.slug);
end $$;
