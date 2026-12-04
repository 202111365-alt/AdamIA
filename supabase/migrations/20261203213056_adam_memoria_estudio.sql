begin;

create table public.adam_study_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  study_context text not null check (char_length(study_context) <= 1200 and study_context ~ '[^[:space:]]')
);

alter table public.adam_study_memory enable row level security;
revoke all on public.adam_study_memory from public, anon, authenticated;
grant select, insert, update, delete on public.adam_study_memory to authenticated;

create policy access_own on public.adam_study_memory for all to authenticated
  using ((select adam_private.urp_user_id()) = user_id)
  with check ((select adam_private.urp_user_id()) = user_id);

notify pgrst, 'reload schema';
commit;
