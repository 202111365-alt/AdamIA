begin;

-- Mantener los identificadores de cursos y sus relaciones con las herramientas personales.
alter table public.adam_courses
  add column teacher_record_id uuid,
  add column assignment_active boolean not null default false,
  add constraint adam_active_assignment_has_source check (not assignment_active or teacher_record_id is not null),
  add unique (teacher_record_id, user_id);
create index adam_teacher_records_email on public.adam_teacher_records (lower(email));

drop policy read_own on public.adam_courses;
drop policy write_own on public.adam_courses;
create policy student_read_assigned_courses on public.adam_courses for select to authenticated
  using (assignment_active and user_id = (select adam_private.urp_user_id()));
create policy student_update_course_preferences on public.adam_courses for update to authenticated
  using (assignment_active and user_id = (select adam_private.urp_user_id()))
  with check (assignment_active and user_id = (select adam_private.urp_user_id()));
revoke insert, update, delete on public.adam_courses from authenticated;
grant update (passing_grade, favorite) on public.adam_courses to authenticated;

drop policy read_own on public.adam_grades;
drop policy write_own on public.adam_grades;
create policy student_read_assigned_grades on public.adam_grades for select to authenticated
  using (user_id = (select adam_private.urp_user_id()) and exists (
    select 1 from public.adam_courses where id = course_id and assignment_active
  ));
revoke insert, update, delete on public.adam_grades from authenticated;

-- Una asignación se enlaza solo con una cuenta que verificó el correo del padrón.
create function adam_private.sync_assignment(record_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  roster public.adam_teacher_records%rowtype;
  student_id uuid;
  class_id uuid;
  teacher_email text;
begin
  select * into roster from public.adam_teacher_records where id = record_id;
  if found then
    select id into student_id from auth.users
      where lower(email) = lower(roster.email) and email_confirmed_at is not null;
  end if;

  update public.adam_courses set assignment_active = false
    where teacher_record_id = record_id and assignment_active and user_id is distinct from student_id;
  if student_id is null then return; end if;

  select email into teacher_email from auth.users where id = roster.teacher_id;
  insert into public.adam_courses (user_id, name, teacher, teacher_record_id, assignment_active)
    values (student_id, btrim(roster.course), left(coalesce(teacher_email, ''), 160), record_id, true)
    on conflict (teacher_record_id, user_id) do update set
      name = excluded.name, teacher = excluded.teacher, assignment_active = true
    returning id into class_id;

  if roster.grade is null then
    delete from public.adam_grades where id = class_id and course_id = class_id;
  else
    insert into public.adam_grades (id, user_id, course_id, title, score, weight, assessed_on)
      values (class_id, student_id, class_id, 'Nota actual del docente', roster.grade, 100,
        (roster.updated_at at time zone 'America/Lima')::date)
      on conflict (id) do update set score = excluded.score, assessed_on = excluded.assessed_on
      where adam_grades.course_id = excluded.course_id and adam_grades.score is distinct from excluded.score;
  end if;
end;
$$;
revoke all on function adam_private.sync_assignment(uuid) from public, anon, authenticated;

create function adam_private.on_roster_assignment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.id, lower(new.email)) is distinct from (old.id, lower(old.email)) then
    raise exception 'El correo de una asignación existente no se puede cambiar.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    perform pg_catalog.pg_advisory_xact_lock(19034, pg_catalog.hashtext(lower(old.email)));
    perform adam_private.sync_assignment(old.id);
  else
    perform pg_catalog.pg_advisory_xact_lock(19034, pg_catalog.hashtext(lower(new.email)));
    perform adam_private.sync_assignment(new.id);
  end if;
  return null;
end;
$$;
revoke all on function adam_private.on_roster_assignment_change() from public, anon, authenticated;
create trigger adam_sync_roster_assignment after insert or delete or update of id, email, course, grade
  on public.adam_teacher_records for each row execute function adam_private.on_roster_assignment_change();

create function adam_private.on_student_identity_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  emails text[] := array[lower(new.email)];
  address text;
  record_id uuid;
begin
  if tg_op = 'UPDATE' then emails := emails || lower(old.email); end if;
  for address in select distinct email from unnest(emails) as item(email)
    where email is not null order by email
  loop
    perform pg_catalog.pg_advisory_xact_lock(19034, pg_catalog.hashtext(address));
    for record_id in select id from public.adam_teacher_records where lower(email) = address loop
      perform adam_private.sync_assignment(record_id);
    end loop;
  end loop;
  return null;
end;
$$;
revoke all on function adam_private.on_student_identity_change() from public, anon, authenticated;
create trigger adam_sync_student_identity after insert or update of email, email_confirmed_at
  on auth.users for each row execute function adam_private.on_student_identity_change();

do $$
declare record_id uuid;
begin
  for record_id in select id from public.adam_teacher_records loop
    perform adam_private.sync_assignment(record_id);
  end loop;
end;
$$;

-- Las confirmaciones antiguas de la IA tampoco pueden alterar el padrón o las notas.
alter function public.adam_confirm_chat_change(uuid, boolean) rename to adam_confirm_personal_chat_change;
alter function public.adam_confirm_personal_chat_change(uuid, boolean) set schema adam_private;
revoke all on function adam_private.adam_confirm_personal_chat_change(uuid, boolean) from public, anon, authenticated;

create function public.adam_confirm_chat_change(proposal_id uuid, approve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  draft public.adam_chat_proposals%rowtype;
begin
  if owner_id is null or approve is null then
    raise exception 'Acceso institucional requerido.' using errcode = '42501';
  end if;
  select * into draft from public.adam_chat_proposals where id = proposal_id and user_id = owner_id for update;
  if not found then return 'missing'; end if;
  if draft.status = 'pending' and approve and (
    draft.kind = 'grade.update' or (draft.kind = 'core.batch' and exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(draft.payload->'actions') = 'array'
        then draft.payload->'actions' else '[]'::jsonb end) as entry(action)
      where action->>'entity' in ('course', 'grade')
    ))
  ) then
    update public.adam_chat_proposals set status = 'stale' where id = draft.id;
    return 'stale';
  end if;
  return adam_private.adam_confirm_personal_chat_change(proposal_id, approve);
end;
$$;
revoke all on function public.adam_confirm_chat_change(uuid, boolean) from public, anon;
grant execute on function public.adam_confirm_chat_change(uuid, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'adam_courses') then
    alter publication supabase_realtime add table public.adam_courses;
  end if;
end;
$$;
notify pgrst, 'reload schema';
commit;
