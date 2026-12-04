begin;

-- Solo metadatos de consumo. No almacena conversaciones ni datos de estudiantes.
create table adam_private.teacher_ai_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.adam_teachers(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
create index adam_teacher_ai_rate on adam_private.teacher_ai_requests(teacher_id, created_at);
alter table adam_private.teacher_ai_requests enable row level security;
revoke all on adam_private.teacher_ai_requests from public, anon, authenticated;

create function public.adam_teacher_claim_ai() returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := adam_private.teacher_id();
begin
  if owner_id is null then raise exception 'ADAM_DOCENTE_NO_AUTORIZADO' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('teacher-ai:' || owner_id::text, 0));
  delete from adam_private.teacher_ai_requests where teacher_id = owner_id and created_at <= now() - interval '1 day';
  if (select count(*) from adam_private.teacher_ai_requests where teacher_id = owner_id and created_at > now() - interval '1 minute') >= 6
    or (select count(*) from adam_private.teacher_ai_requests where teacher_id = owner_id) >= 100 then return false; end if;
  insert into adam_private.teacher_ai_requests(teacher_id) values (owner_id);
  return true;
end;
$$;
revoke all on function public.adam_teacher_claim_ai() from public, anon;
grant execute on function public.adam_teacher_claim_ai() to authenticated;

commit;
