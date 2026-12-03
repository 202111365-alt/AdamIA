begin;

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
  if (select count(*) from adam_private.ai_runs where user_id = account and started_at > now() - interval '1 minute') >= 6 then
    return 'rate_limited';
  end if;
  if previous.message_id is null then
    insert into adam_private.ai_runs(message_id, user_id) values (request_message, account);
  else
    update adam_private.ai_runs set started_at = now() where message_id = request_message and user_id = account;
  end if;
  return 'claimed';
end;
$$;

commit;
