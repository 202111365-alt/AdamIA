begin;

drop function public.adam_add_message(uuid, text);
create function public.adam_add_message(requested_thread uuid, message_text text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  conversation_id uuid := requested_thread;
  message_id uuid;
begin
  if owner_id is null then raise exception 'Acceso institucional requerido.' using errcode = '42501'; end if;
  if conversation_id is null then
    insert into public.adam_threads (user_id, title)
    values (owner_id, left(btrim(message_text), 100)) returning id into conversation_id;
  elsif not exists (select 1 from public.adam_threads where id = conversation_id and user_id = owner_id) then
    raise exception 'Conversación no disponible.' using errcode = '42501';
  end if;
  insert into public.adam_messages (user_id, thread_id, role, content)
  values (owner_id, conversation_id, 'user', btrim(message_text)) returning id into message_id;
  return jsonb_build_object('threadId', conversation_id, 'messageId', message_id);
end;
$$;

revoke all on function public.adam_add_message(uuid, text) from public, anon;
grant execute on function public.adam_add_message(uuid, text) to authenticated;

create table adam_private.ai_runs (
  message_id uuid primary key references public.adam_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index adam_ai_runs_rate on adam_private.ai_runs(user_id, started_at);
alter table adam_private.ai_runs enable row level security;

create function public.adam_claim_ai(account uuid, request_message uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if not exists (select 1 from public.adam_messages where user_id = account and id = request_message and role = 'user') then
    return 'missing';
  end if;
  if exists (select 1 from adam_private.ai_runs where message_id = request_message) then return 'duplicate'; end if;
  if (select count(*) from adam_private.ai_runs where user_id = account and started_at > now() - interval '1 minute') >= 6 then
    return 'rate_limited';
  end if;
  insert into adam_private.ai_runs(message_id, user_id) values (request_message, account);
  return 'claimed';
end;
$$;

create function public.adam_finish_ai(account uuid, request_message uuid, assistant_text text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare conversation_id uuid;
begin
  update adam_private.ai_runs set completed_at = now()
  where message_id = request_message and user_id = account and completed_at is null;
  if not found then return false; end if;
  select thread_id into conversation_id from public.adam_messages where id = request_message and user_id = account and role = 'user';
  if conversation_id is null then return false; end if;
  insert into public.adam_messages(user_id, thread_id, role, content)
    values (account, conversation_id, 'assistant', assistant_text);
  return true;
end;
$$;

revoke all on function public.adam_claim_ai(uuid, uuid), public.adam_finish_ai(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.adam_claim_ai(uuid, uuid), public.adam_finish_ai(uuid, uuid, text) to service_role;

commit;
