begin;

create schema if not exists adam_private;
revoke all on schema adam_private from public;
grant usage on schema adam_private to authenticated;

create function public.adam_before_user_created(event jsonb)
returns jsonb
language sql stable
set search_path = ''
as $$
  select case
    when lower(coalesce(event #>> '{user,email}', '')) ~ '^[^@[:space:]]+@urp[.]edu[.]pe$'
      and coalesce(event #>> '{user,app_metadata,provider}', '') in ('email', 'google')
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Usa una cuenta institucional @urp.edu.pe.'))
  end;
$$;

revoke all on function public.adam_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.adam_before_user_created(jsonb) to supabase_auth_admin;

create function adam_private.urp_user_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select id from auth.users
  where id = (select auth.uid())
    and email_confirmed_at is not null
    and lower(email) ~ '^[^@[:space:]]+@urp[.]edu[.]pe$'
    and (banned_until is null or banned_until <= now());
$$;

revoke all on function adam_private.urp_user_id() from public;
grant execute on function adam_private.urp_user_id() to authenticated;

create table public.adam_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 120),
  semester text not null default '' check (char_length(semester) <= 30),
  notifications boolean not null default true,
  theme text not null default 'dark' check (theme in ('light', 'dark')),
  accent text check (accent is null or accent ~ '^#[0-9a-fA-F]{6}$'),
  sidebar_pinned boolean not null default false,
  passing_grade numeric(4,2) not null default 11 check (passing_grade between 0 and 20)
);

create table public.adam_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  teacher text not null default '' check (char_length(teacher) <= 160),
  color text not null default '#778c46' check (color ~ '^#[0-9a-fA-F]{6}$'),
  favorite boolean not null default false,
  description text not null default '' check (char_length(description) <= 4000),
  units text[] not null default '{}' check (cardinality(units) <= 100),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.adam_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  due date not null,
  priority text not null check (priority in ('Alta', 'Media', 'Baja')),
  status text not null check (status in ('Pendiente', 'En progreso', 'Completada')),
  progress smallint not null default 0 check (progress between 0 and 100),
  foreign key (user_id, course_id) references public.adam_courses(user_id, id) on delete cascade,
  unique (user_id, id)
);

create table public.adam_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid,
  task_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  date date not null,
  time time not null,
  type text not null check (type in ('Clase', 'Examen', 'Tarea', 'Estudio')),
  foreign key (user_id, course_id) references public.adam_courses(user_id, id) on delete cascade,
  foreign key (user_id, task_id) references public.adam_tasks(user_id, id) on delete cascade,
  unique (user_id, task_id)
);

create table public.adam_resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  type text not null check (type in ('PDF', 'Video', 'Enlace', 'Nota')),
  favorite boolean not null default false,
  url text check (url is null or (char_length(url) <= 2048 and url ~* '^https?://')),
  content text check (content is null or char_length(content) <= 20000),
  created_at timestamptz not null default now(),
  foreign key (user_id, course_id) references public.adam_courses(user_id, id) on delete cascade
);

create table public.adam_grades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  score numeric(4,2) not null check (score between 0 and 20),
  weight numeric(5,2) not null check (weight > 0 and weight <= 100),
  assessed_on date not null,
  foreign key (user_id, course_id) references public.adam_courses(user_id, id) on delete cascade
);

create table public.adam_study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  minutes integer not null check (minutes between 1 and 1440)
);

create table public.adam_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid not null,
  remind_at timestamptz not null,
  dismissed_at timestamptz,
  foreign key (user_id, task_id) references public.adam_tasks(user_id, id) on delete cascade,
  unique (user_id, task_id)
);

create table public.adam_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.adam_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  thread_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(btrim(content)) between 1 and 12000),
  created_at timestamptz not null default now(),
  foreign key (user_id, thread_id) references public.adam_threads(user_id, id) on delete cascade
);

create index adam_tasks_owner_due on public.adam_tasks (user_id, due);
create index adam_events_owner_date on public.adam_events (user_id, date, time);
create index adam_grades_owner_course on public.adam_grades (user_id, course_id, assessed_on);
create index adam_resources_owner_course on public.adam_resources (user_id, course_id);
create index adam_study_owner_date on public.adam_study_sessions (user_id, date);
create index adam_reminders_owner_date on public.adam_reminders (user_id, remind_at);
create index adam_messages_owner_thread on public.adam_messages (user_id, thread_id, created_at);

do $$
declare relation text;
begin
  foreach relation in array array[
    'adam_preferences', 'adam_courses', 'adam_tasks', 'adam_events',
    'adam_resources', 'adam_grades', 'adam_study_sessions', 'adam_reminders',
    'adam_threads', 'adam_messages'
  ]
  loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation);
    execute format(
      'create policy read_own on public.%I for select to authenticated using ((select adam_private.urp_user_id()) = user_id)',
      relation
    );
    if relation not in ('adam_events', 'adam_messages') then
      execute format(
        'create policy write_own on public.%I for all to authenticated using ((select adam_private.urp_user_id()) = user_id) with check ((select adam_private.urp_user_id()) = user_id)',
        relation
      );
    end if;
  end loop;
end $$;

create policy write_manual_event on public.adam_events for all to authenticated
using ((select adam_private.urp_user_id()) = user_id and task_id is null)
with check ((select adam_private.urp_user_id()) = user_id and task_id is null);

revoke insert, update, delete on public.adam_messages from authenticated;

create function adam_private.sync_task_event()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.adam_events (user_id, course_id, task_id, title, date, time, type)
  values (new.user_id, new.course_id, new.id, new.title, new.due, '23:59', 'Tarea')
  on conflict (user_id, task_id) do update set
    course_id = excluded.course_id, title = excluded.title, date = excluded.date;
  return new;
end;
$$;

revoke all on function adam_private.sync_task_event() from public;
create trigger adam_sync_task_event after insert or update of title, course_id, due on public.adam_tasks
for each row execute function adam_private.sync_task_event();

create function public.adam_add_message(requested_thread uuid, message_text text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  conversation_id uuid := requested_thread;
begin
  if owner_id is null then raise exception 'Acceso institucional requerido.' using errcode = '42501'; end if;
  if conversation_id is null then
    insert into public.adam_threads (user_id, title)
    values (owner_id, left(btrim(message_text), 100)) returning id into conversation_id;
  elsif not exists (select 1 from public.adam_threads where id = conversation_id and user_id = owner_id) then
    raise exception 'Conversación no disponible.' using errcode = '42501';
  end if;
  insert into public.adam_messages (user_id, thread_id, role, content)
  values (owner_id, conversation_id, 'user', btrim(message_text));
  return conversation_id;
end;
$$;

revoke all on function public.adam_add_message(uuid, text) from public, anon;
grant execute on function public.adam_add_message(uuid, text) to authenticated;

commit;
