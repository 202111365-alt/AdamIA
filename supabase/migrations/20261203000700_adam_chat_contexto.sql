begin;

alter table public.adam_courses add column passing_grade numeric(4,2)
  check (passing_grade between 0 and 20);
alter table public.adam_messages add column ai_private boolean not null default false;

create table adam_private.ai_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now()
);
create index adam_ai_attempts_day on adam_private.ai_attempts(started_at);
create index adam_ai_attempts_owner_day on adam_private.ai_attempts(user_id, started_at);
alter table adam_private.ai_attempts enable row level security;

create or replace function public.adam_claim_ai(account uuid, request_message uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare previous adam_private.ai_runs%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if not exists (select 1 from public.adam_messages where user_id = account and id = request_message and role = 'user') then
    return 'missing';
  end if;
  select * into previous from adam_private.ai_runs where message_id = request_message and user_id = account;
  if previous.completed_at is not null or previous.started_at > now() - interval '1 minute' then
    return 'duplicate';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('adam-chat-daily-quota', 0));
  if (select count(*) from adam_private.ai_attempts where user_id = account and started_at > now() - interval '1 minute') >= 6
    or (select count(*) from adam_private.ai_attempts where user_id = account and started_at > now() - interval '24 hours') >= 30
    or (select count(*) from adam_private.ai_attempts where started_at > now() - interval '24 hours') >= 300 then
    return 'rate_limited';
  end if;
  delete from adam_private.ai_attempts where started_at <= now() - interval '2 days';
  insert into adam_private.ai_attempts(user_id) values (account);
  if previous.message_id is null then
    insert into adam_private.ai_runs(message_id, user_id) values (request_message, account);
  else
    update adam_private.ai_runs set started_at = now() where message_id = request_message and user_id = account;
  end if;
  return 'claimed';
end;
$$;

create table public.adam_chat_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  thread_id uuid not null,
  message_id uuid not null unique references public.adam_messages(id) on delete cascade,
  kind text not null check (kind in ('task.create', 'grade.update')),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'applied', 'declined', 'stale')),
  created_at timestamptz not null default now(),
  foreign key (user_id, thread_id) references public.adam_threads(user_id, id) on delete cascade
);
create index adam_chat_proposals_owner_thread on public.adam_chat_proposals(user_id, thread_id);
alter table public.adam_chat_proposals enable row level security;
revoke all on public.adam_chat_proposals from public, anon, authenticated;
grant select on public.adam_chat_proposals to authenticated;
create policy read_own on public.adam_chat_proposals for select to authenticated
  using ((select adam_private.urp_user_id()) = user_id);

create function public.adam_chat_outcomes(course_ids uuid[])
returns table (course_id uuid, course_name text, goal numeric, weight numeric, contribution numeric)
language sql stable security invoker
set search_path = ''
as $$
  select c.id, c.name, coalesce(c.passing_grade, p.passing_grade, 11),
    coalesce(sum(g.weight), 0), coalesce(sum(g.score * g.weight) / 100, 0)
  from public.adam_courses c
  left join public.adam_preferences p on p.user_id = c.user_id
  left join public.adam_grades g on g.course_id = c.id and g.user_id = c.user_id
  where c.user_id = (select adam_private.urp_user_id()) and c.id = any(course_ids)
  group by c.id, c.name, c.passing_grade, p.passing_grade;
$$;
revoke all on function public.adam_chat_outcomes(uuid[]) from public, anon;
grant execute on function public.adam_chat_outcomes(uuid[]) to authenticated;

create function public.adam_finish_chat(account uuid, request_message uuid, assistant_text text, private_context boolean, proposed jsonb default null)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  conversation_id uuid;
  assistant_id uuid;
begin
  update adam_private.ai_runs set completed_at = now()
  where message_id = request_message and user_id = account and completed_at is null;
  if not found then return false; end if;
  select thread_id into strict conversation_id from public.adam_messages
    where id = request_message and user_id = account and role = 'user';
  if private_context then
    update public.adam_messages set ai_private = true where id = request_message and user_id = account;
  end if;
  insert into public.adam_messages(user_id, thread_id, role, content, ai_private)
    values (account, conversation_id, 'assistant', assistant_text, private_context) returning id into assistant_id;
  if proposed is not null then
    insert into public.adam_chat_proposals(user_id, thread_id, message_id, kind, payload)
      values (account, conversation_id, assistant_id, proposed->>'kind', proposed - 'kind');
  end if;
  return true;
end;
$$;
revoke all on function public.adam_finish_chat(uuid, uuid, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.adam_finish_chat(uuid, uuid, text, boolean, jsonb) to service_role;

create function public.adam_confirm_chat_change(proposal_id uuid, approve boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  draft public.adam_chat_proposals%rowtype;
  outcome text := 'applied';
  class_id uuid;
begin
  if owner_id is null or approve is null then
    raise exception 'Acceso institucional requerido.' using errcode = '42501';
  end if;
  select * into draft from public.adam_chat_proposals where id = proposal_id and user_id = owner_id for update;
  if not found then return 'missing'; end if;
  if draft.status <> 'pending' then return draft.status; end if;
  if not approve then
    outcome := 'declined';
  elsif draft.created_at < now() - interval '7 days' then
    outcome := 'stale';
  elsif draft.kind = 'task.create' then
    class_id := nullif(draft.payload->>'courseId', '')::uuid;
    if class_id is not null and not exists (
      select 1 from public.adam_courses where id = class_id and user_id = owner_id for key share
    ) then
      outcome := 'stale';
    else
      insert into public.adam_tasks(user_id, course_id, title, due, priority, status)
      values (owner_id, class_id, draft.payload->>'title', (draft.payload->>'due')::date, draft.payload->>'priority', 'Pendiente');
    end if;
  elsif draft.kind = 'grade.update' then
    update public.adam_grades set score = (draft.payload->>'score')::numeric
    where id = (draft.payload->>'gradeId')::uuid and user_id = owner_id
      and score = (draft.payload->>'expectedScore')::numeric;
    if not found then outcome := 'stale'; end if;
  end if;
  update public.adam_chat_proposals set status = outcome where id = draft.id;
  return outcome;
end;
$$;
revoke all on function public.adam_confirm_chat_change(uuid, boolean) from public, anon;
grant execute on function public.adam_confirm_chat_change(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
