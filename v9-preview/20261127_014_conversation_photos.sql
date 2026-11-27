-- Additive V9 attachment migration. Run as one transaction after reviewing the target.
-- conversations.conversation_id is the existing text primary key. Existing table RLS is unchanged.
begin;

alter table public.conversations add column if not exists photo_paths jsonb;

create or replace function public.valid_conversation_photo_paths(paths jsonb, conversation_key text)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select case
    when paths is null then true
    when jsonb_typeof(paths) <> 'array' then false
    when jsonb_array_length(paths) > 4 then false
    else (
      select count(*) = count(distinct item) and coalesce(bool_and(
        jsonb_typeof(item) = 'string' and
        (item #>> '{}') ~ '^[A-Za-z0-9_-]{1,180}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' and
        split_part(item #>> '{}', '/', 1) = conversation_key
      ),true)
      from jsonb_array_elements(paths) as photo(item)
    )
  end;
$$;

alter table public.conversations drop constraint if exists conversations_photo_paths_check;
alter table public.conversations add constraint conversations_photo_paths_check
  check (public.valid_conversation_photo_paths(photo_paths,conversation_id) is true);

-- Replace only the previously verified note-or-next-topic constraint.
alter table public.conversations drop constraint conversations_check;
alter table public.conversations add constraint conversations_check check (
  length(btrim(note)) > 0 or length(btrim(next_topic)) > 0 or
  case when jsonb_typeof(photo_paths) = 'array' then jsonb_array_length(photo_paths) > 0 else false end
);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('conversation-photos','conversation-photos',false,1048576,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=1048576,allowed_mime_types=array['image/jpeg'];

drop policy if exists "members can read conversation photos" on storage.objects;
create policy "members can read conversation photos" on storage.objects
for select to authenticated using (
  bucket_id='conversation-photos' and
  exists (select 1 from public.app_members m where m.user_id=(select auth.uid()) and m.active=true) and
  (
    exists (
      select 1 from public.conversations c
      where c.conversation_id=split_part(name,'/',1) and c.photo_paths @> jsonb_build_array(name)
    ) or
    -- Editors can confirm retry uploads and clean up former references uploaded by another editor.
    exists (
      select 1 from public.app_members m where m.user_id=(select auth.uid()) and m.active=true and m.role in ('owner','editor')
    )
  )
);
drop policy if exists "editors can upload conversation photos" on storage.objects;
create policy "editors can upload conversation photos" on storage.objects
for insert to authenticated with check (
  bucket_id='conversation-photos' and
  name ~ '^[A-Za-z0-9_-]{1,180}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' and
  exists (select 1 from public.app_members m where m.user_id=(select auth.uid()) and m.active=true and m.role in ('owner','editor'))
);
drop policy if exists "editors can remove unused conversation photos" on storage.objects;
create policy "editors can remove unused conversation photos" on storage.objects
for delete to authenticated using (
  bucket_id='conversation-photos' and
  exists (select 1 from public.app_members m where m.user_id=(select auth.uid()) and m.active=true and m.role in ('owner','editor')) and
  not exists (
    select 1 from public.conversations c
    where c.conversation_id=split_part(name,'/',1) and c.photo_paths @> jsonb_build_array(name)
  )
);

notify pgrst, 'reload schema';
commit;
