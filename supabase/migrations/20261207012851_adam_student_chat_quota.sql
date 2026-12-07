begin;

alter table adam_private.ai_attempts
  add column lease_id uuid,
  add column refunded boolean not null default false;

create function adam_private.reserve_student_ai(account uuid, request_message uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  previous adam_private.ai_runs%rowtype;
  active_lease uuid;
  retry_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if not exists (select 1 from public.adam_messages where user_id = account and id = request_message and role = 'user') then
    return jsonb_build_object('status', 'missing');
  end if;
  select * into previous from adam_private.ai_runs where message_id = request_message and user_id = account for update;
  if previous.completed_at is not null or previous.started_at > now() - interval '1 minute' then
    return jsonb_build_object('status', 'duplicate');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('adam-chat-daily-quota', 0));
  -- The Nth newest attempt is the one that must expire to admit another request.
  -- The minute and project limits include failed attempts to protect the shared provider.
  select greatest(
    (select started_at + interval '1 minute' from adam_private.ai_attempts
      where user_id = account and started_at > now() - interval '1 minute'
      order by started_at desc limit 1 offset 5),
    (select started_at + interval '24 hours' from adam_private.ai_attempts
      where user_id = account and not refunded and started_at > now() - interval '24 hours'
      order by started_at desc limit 1 offset 99),
    (select started_at + interval '24 hours' from adam_private.ai_attempts
      where started_at > now() - interval '24 hours'
      order by started_at desc limit 1 offset 299)
  ) into retry_at;
  if retry_at is not null then
    return jsonb_build_object('status', 'rate_limited', 'retry_at', retry_at);
  end if;

  delete from adam_private.ai_attempts where started_at <= now() - interval '2 days';
  if previous.message_id is null then
    insert into adam_private.ai_runs(message_id, user_id) values (request_message, account)
      returning lease_id into active_lease;
  else
    update adam_private.ai_runs set started_at = now(), lease_id = gen_random_uuid()
      where message_id = request_message and user_id = account returning lease_id into active_lease;
  end if;
  insert into adam_private.ai_attempts(user_id, lease_id) values (account, active_lease);
  return jsonb_build_object('status', 'claimed', 'lease', active_lease);
end;
$$;
revoke all on function adam_private.reserve_student_ai(uuid, uuid) from public, anon, authenticated;

create or replace function public.adam_claim_ai(account uuid, request_message uuid)
returns text language sql security definer set search_path = '' as $$
  select adam_private.reserve_student_ai(account, request_message)->>'status';
$$;

create or replace function public.adam_begin_chat(account uuid, request_message uuid, academic_only boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  active_lease uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if exists (select 1 from adam_private.ai_runs where message_id = request_message and user_id = account
    and (completed_at is not null or started_at > now() - interval '3 minutes')) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  if academic_only is not true then
    return adam_private.reserve_student_ai(account, request_message);
  end if;
  if not exists (select 1 from public.adam_messages where id = request_message and user_id = account and role = 'user') then
    return jsonb_build_object('status', 'missing');
  end if;
  insert into adam_private.ai_runs(message_id, user_id) values (request_message, account)
  on conflict (message_id) do update set started_at = now(), lease_id = gen_random_uuid()
    where ai_runs.user_id = account and ai_runs.completed_at is null
  returning lease_id into active_lease;
  if active_lease is null then return jsonb_build_object('status', 'duplicate'); end if;
  return jsonb_build_object('status', 'claimed', 'lease', active_lease);
end;
$$;

create or replace function public.adam_release_chat(account uuid, request_message uuid, lease uuid)
returns void language sql security definer set search_path = '' as $$
  with released as (
    delete from adam_private.ai_runs where message_id = request_message and user_id = account
      and lease_id = lease and completed_at is null
    returning user_id, lease_id
  )
  update adam_private.ai_attempts a set refunded = true from released r
    where a.user_id = r.user_id and a.lease_id = r.lease_id;
$$;

commit;
