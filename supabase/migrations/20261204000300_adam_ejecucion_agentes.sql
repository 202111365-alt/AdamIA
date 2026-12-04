begin;

alter table public.adam_messages add column agent_execution jsonb;
alter table public.adam_messages add constraint adam_messages_agent_execution_check check (
  agent_execution is null or (role = 'assistant' and ai_private and jsonb_typeof(agent_execution) = 'object'
    and pg_column_size(agent_execution) <= 16000)
);

create index adam_events_owner_date_time on public.adam_events(user_id, date, time);

create function adam_private.finish_chat(
  account uuid, request_message uuid, assistant_text text, private_context boolean, proposed jsonb, execution jsonb
) returns boolean
language plpgsql security invoker set search_path = '' as $$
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
  insert into public.adam_messages(user_id, thread_id, role, content, ai_private, agent_execution)
    values (account, conversation_id, 'assistant', assistant_text, private_context, execution) returning id into assistant_id;
  if proposed is not null then
    insert into public.adam_chat_proposals(user_id, thread_id, message_id, kind, payload)
      values (account, conversation_id, assistant_id, proposed->>'kind', proposed - 'kind');
  end if;
  return true;
end;
$$;
revoke all on function adam_private.finish_chat(uuid, uuid, text, boolean, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.adam_finish_chat(account uuid, request_message uuid, assistant_text text, private_context boolean, proposed jsonb default null)
returns boolean language sql security definer set search_path = '' as $$
  select adam_private.finish_chat(account, request_message, assistant_text, private_context, proposed, null);
$$;

create function public.adam_finish_agent_chat(account uuid, request_message uuid, assistant_text text, private_context boolean, proposed jsonb, execution jsonb)
returns boolean language sql security definer set search_path = '' as $$
  select adam_private.finish_chat(account, request_message, assistant_text, private_context, proposed, execution);
$$;
revoke all on function public.adam_finish_agent_chat(uuid, uuid, text, boolean, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.adam_finish_agent_chat(uuid, uuid, text, boolean, jsonb, jsonb) to service_role;

create function adam_private.study_schedule_available(owner_id uuid, schedule jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  slot jsonb;
  day date;
  starts time;
  ends time;
begin
  if jsonb_typeof(schedule) is distinct from 'array' or jsonb_array_length(schedule) not between 1 and 4 then
    return false;
  end if;
  -- Serialize confirmations for the same student, including separate proposals for the same slot.
  perform pg_advisory_xact_lock(hashtextextended('adam-study:' || owner_id::text, 0));
  for slot in select value from jsonb_array_elements(schedule) loop
    day := (slot->>'date')::date;
    starts := (slot->>'start')::time;
    ends := (slot->>'end')::time;
    if day is null or starts is null or ends is null or ends - starts not between interval '25 minutes' and interval '45 minutes'
      or day + starts <= (now() at time zone 'America/Lima') then return false; end if;
    if exists (select 1 from public.adam_events e where e.user_id = owner_id and e.date = day
        and e.time < ends and e.date + e.time + interval '1 hour' > day + starts) then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function adam_private.study_schedule_available(uuid, jsonb) from public, anon, authenticated;

create or replace function public.adam_confirm_chat_change(proposal_id uuid, approve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  draft public.adam_chat_proposals%rowtype;
  action jsonb;
  outcome text := 'applied';
begin
  if owner_id is null or approve is null then
    raise exception 'Acceso institucional requerido.' using errcode = '42501';
  end if;
  select * into draft from public.adam_chat_proposals where id = proposal_id and user_id = owner_id for update;
  if not found then return 'missing'; end if;
  if draft.kind <> 'core.batch' then return adam_private.adam_confirm_chat_change(proposal_id, approve); end if;
  if draft.status <> 'pending' then return draft.status; end if;
  if not approve then
    outcome := 'declined';
  elsif draft.created_at < now() - interval '7 days' then
    outcome := 'stale';
  else
    begin
      if jsonb_typeof(draft.payload->'actions') is distinct from 'array'
        or jsonb_array_length(draft.payload->'actions') not between 1 and 8 then raise sqlstate '22023'; end if;
      if draft.payload ? 'study_schedule' and (
        not exists (select 1 from public.adam_preferences p where p.user_id = owner_id and p.chat_academic)
        or not adam_private.study_schedule_available(owner_id, draft.payload->'study_schedule')
      ) then raise sqlstate '22023'; end if;
      for action in select value from jsonb_array_elements(draft.payload->'actions') loop
        perform adam_private.apply_core_action(owner_id, action);
      end loop;
    exception when data_exception or integrity_constraint_violation then
      outcome := 'stale';
    end;
  end if;
  update public.adam_chat_proposals set status = outcome where id = draft.id and user_id = owner_id;
  return outcome;
end;
$$;

notify pgrst, 'reload schema';
commit;
