alter table public.adam_preferences
  add column chat_academic boolean not null default false,
  add column chat_history boolean not null default false,
  add column chat_study_memory boolean not null default false;
