begin;

create or replace function adam_private.study_schedule_available(owner_id uuid, schedule jsonb)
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
  perform pg_advisory_xact_lock(hashtextextended('adam-study:' || owner_id::text, 0));
  for slot in select value from jsonb_array_elements(schedule) loop
    day := (slot->>'date')::date;
    starts := (slot->>'start')::time;
    ends := (slot->>'end')::time;
    if day is null or starts is null or ends is null or ends - starts not between interval '25 minutes' and interval '45 minutes'
      or day + starts <= (now() at time zone 'America/Lima') then return false; end if;
    if exists (select 1 from public.adam_events e where e.user_id = owner_id and e.date between day - 1 and day
        and e.date + e.time < day + ends and e.date + e.time + interval '1 hour' > day + starts) then return false; end if;
  end loop;
  return true;
end;
$$;

commit;
