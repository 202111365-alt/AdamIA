begin;

alter table public.adam_preferences
  alter column chat_academic set default true,
  alter column chat_history set default true,
  alter column chat_study_memory set default true;

-- Give existing institutional student accounts an initial preference row only
-- when they have never saved one. Preserve any values they already chose.
insert into public.adam_preferences (user_id)
select u.id
from auth.users u
where u.email_confirmed_at is not null
  and lower(coalesce(u.email, '')) ~ '^[^@[:space:]]+@urp[.]edu[.]pe$'
  and not exists (select 1 from public.adam_teachers t where t.user_id = u.id)
  and not exists (select 1 from public.adam_preferences p where p.user_id = u.id)
on conflict (user_id) do nothing;

create or replace function adam_private.initialize_student_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(coalesce(new.email, '')) ~ '^[^@[:space:]]+@urp[.]edu[.]pe$'
    and not exists (select 1 from public.adam_teachers t where t.user_id = new.id) then
    insert into public.adam_preferences (user_id)
    values (new.id)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function adam_private.initialize_student_preferences() from public, anon, authenticated;

create trigger adam_initialize_student_preferences
  after insert on auth.users
  for each row execute function adam_private.initialize_student_preferences();

commit;
