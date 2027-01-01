begin;
-- Additive only. NULL = nothing corrected: the app reads the themes from the memos.
alter table public.people add column if not exists topic_stars jsonb;
alter table public.people drop constraint if exists people_topic_stars_check;
alter table public.people add constraint people_topic_stars_check check (
  topic_stars is null or (
    jsonb_typeof(topic_stars) = 'object'
    and topic_stars <> '{}'::jsonb
    and topic_stars - array['food','travel','game','school','work','family','local','sports','hobby'] = '{}'::jsonb
  )
);
comment on column public.people.topic_stars is 'Hand corrections of conversation themes: true = talked about; a timestamp = set back to not yet at that time. NULL = none.';
notify pgrst, 'reload schema';
commit;
