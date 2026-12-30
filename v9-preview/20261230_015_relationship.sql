begin;
-- Additive only. NULL keeps every existing person as is: the app treats someone with a workplace as work.
alter table public.people add column if not exists relationship_kinds jsonb;
alter table public.people add column if not exists connection_note text;

alter table public.people drop constraint if exists people_relationship_kinds_check;
alter table public.people add constraint people_relationship_kinds_check check (
  relationship_kinds is null or (
    jsonb_typeof(relationship_kinds) = 'array'
    and relationship_kinds <> '[]'::jsonb
    and relationship_kinds <@ '["work", "family", "friend", "other"]'::jsonb
  )
);
alter table public.people drop constraint if exists people_connection_note_check;
alter table public.people add constraint people_connection_note_check
  check (connection_note is null or char_length(connection_note) <= 100);

comment on column public.people.relationship_kinds is 'How the user knows this person: work, family, friend, other (several allowed). NULL = not chosen.';
comment on column public.people.connection_note is 'One short phrase for a non-work connection.';
notify pgrst, 'reload schema';
commit;
