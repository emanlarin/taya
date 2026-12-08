-- ===========================================================================
-- 0005: Group photos (owner/admin can set one; initials are shown otherwise)
-- Additive and safe to re-run. Run it BEFORE deploying code that uses it.
-- ===========================================================================

alter table public.groups add column if not exists photo_url text;

-- Only a file from this group's own folder may be used (no outside links).
alter table public.groups drop constraint if exists groups_photo_url_check;
alter table public.groups add constraint groups_photo_url_check check (
  photo_url is null
  or photo_url like '%/storage/v1/object/public/group-photos/' || id::text || '/%'
);

-- Public bucket (like avatars): 2 MB cap, images only. Path = <group_id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-photos', 'group-photos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists group_photos_select on storage.objects;
create policy group_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'group-photos' and public.is_group_admin(((storage.foldername(name))[1])::uuid));
drop policy if exists group_photos_insert on storage.objects;
create policy group_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'group-photos' and public.is_group_admin(((storage.foldername(name))[1])::uuid));
drop policy if exists group_photos_delete on storage.objects;
create policy group_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'group-photos' and public.is_group_admin(((storage.foldername(name))[1])::uuid));
