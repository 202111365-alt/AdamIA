begin;

create table public.adam_student_recommendations (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid(),
  record_id uuid not null,
  advice text not null check (char_length(btrim(advice)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (record_id, teacher_id) references public.adam_teacher_records(id, teacher_id) on delete cascade
);
create index adam_recommendation_record on public.adam_student_recommendations (record_id, created_at desc);
alter table public.adam_student_recommendations enable row level security;
revoke all on public.adam_student_recommendations from public, anon, authenticated;
grant select, insert on public.adam_student_recommendations to authenticated;
grant all on public.adam_student_recommendations to service_role;
create policy adam_recommendation_read on public.adam_student_recommendations for select to authenticated using (
  teacher_id = (select adam_private.teacher_id()) or record_id in (
    select c.teacher_record_id from public.adam_courses c where c.user_id = (select adam_private.urp_user_id()) and c.assignment_active
  )
);
create policy adam_recommendation_create on public.adam_student_recommendations for insert to authenticated
  with check (teacher_id = (select adam_private.teacher_id()));

create function public.adam_recommendations_for_student()
returns table(id uuid, course_id uuid, advice text, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.id, c.id, r.advice, r.created_at from public.adam_student_recommendations r
    join public.adam_courses c on c.teacher_record_id = r.record_id
    where c.user_id = (select adam_private.urp_user_id()) and c.assignment_active;
$$;

create function public.adam_assistant_calendar_ids()
returns table(id uuid) language sql stable security invoker set search_path = '' as $$
  select distinct e.id from public.adam_chat_proposals p
  cross join lateral jsonb_array_elements(case when jsonb_typeof(p.payload->'actions') = 'array' then p.payload->'actions' else '[]'::jsonb end) a
  join public.adam_events e on e.user_id = p.user_id and (
    (a->>'entity' = 'event' and e.id::text = a->>'id') or (a->>'entity' = 'task' and e.task_id::text = a->>'id')
  )
  where p.user_id = (select adam_private.urp_user_id()) and p.status = 'applied' and a->>'operation' = 'create';
$$;
create function public.adam_student_exam_calendar(first_day date, last_day date)
returns table(event_date date, event_time time) language sql stable security invoker set search_path = '' as $$
  select p.due_on, p.starts_at from public.adam_class_posts p
    join public.adam_courses c on c.academic_class_id = p.academic_class_id
    where c.user_id = (select adam_private.urp_user_id()) and c.assignment_active
      and p.kind = 'exam' and p.due_on between first_day and last_day;
$$;
revoke all on function public.adam_recommendations_for_student(), public.adam_assistant_calendar_ids(),
  public.adam_student_exam_calendar(date, date) from public, anon, authenticated;
grant execute on function public.adam_recommendations_for_student(), public.adam_assistant_calendar_ids(),
  public.adam_student_exam_calendar(date, date) to authenticated;

create or replace function adam_private.study_schedule_available(owner_id uuid, schedule jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  slot jsonb;
  day date;
  starts time;
  ends time;
begin
  if jsonb_typeof(schedule) is distinct from 'array' or jsonb_array_length(schedule) not between 1 and 4 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('adam-study:' || owner_id::text, 0));
  for slot in select value from jsonb_array_elements(schedule) loop
    day := (slot->>'date')::date;
    starts := (slot->>'start')::time;
    ends := (slot->>'end')::time;
    if day is null or starts is null or ends is null or ends - starts not between interval '25 minutes' and interval '45 minutes'
      or day + starts <= (now() at time zone 'America/Lima') then return false; end if;
    if exists (select 1 from public.adam_events e where e.user_id = owner_id and e.date between day - 1 and day
        and e.date + e.time < day + ends and e.date + e.time + interval '1 hour' > day + starts)
      or exists (select 1 from public.adam_courses c join public.adam_class_posts p on p.academic_class_id = c.academic_class_id
        where c.user_id = owner_id and c.assignment_active and p.kind = 'exam' and p.due_on between day - 1 and day
        and p.due_on + p.starts_at < day + ends and p.due_on + p.starts_at + interval '1 hour' > day + starts)
    then return false; end if;
  end loop;
  return true;
end;
$$;

notify pgrst, 'reload schema';
commit;
