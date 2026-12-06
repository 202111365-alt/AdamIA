begin;

create table public.adam_classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.adam_teachers(user_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  unique (id, teacher_id)
);
create unique index adam_class_name_per_teacher on public.adam_classes (teacher_id, lower(btrim(name)));
alter table public.adam_teacher_records add column academic_class_id uuid;
alter table public.adam_teacher_records add foreign key (academic_class_id, teacher_id) references public.adam_classes(id, teacher_id);
alter table public.adam_courses add column academic_class_id uuid references public.adam_classes(id) on delete set null;
create index adam_course_membership on public.adam_courses (user_id, academic_class_id) where assignment_active and academic_class_id is not null;
create index adam_teacher_records_class on public.adam_teacher_records (academic_class_id, teacher_id);

create table public.adam_class_posts (
  id uuid primary key default gen_random_uuid(),
  academic_class_id uuid not null references public.adam_classes(id) on delete cascade,
  kind text not null check (kind in ('task', 'exam', 'announcement', 'material')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 4000),
  due_on date check (due_on is null or due_on between date '2000-01-01' and date '2100-12-31'),
  starts_at time check (starts_at is null or starts_at < time '24:00'),
  url text check (url is null or (char_length(url) <= 2048 and url ~* '^https?://[^[:space:]]+$')),
  created_at timestamptz not null default now(),
  check ((kind = 'exam' and due_on is not null and starts_at is not null)
    or (kind = 'task' and due_on is not null and starts_at is null)
    or (kind in ('announcement', 'material') and due_on is null and starts_at is null)),
  check (kind = 'material' or url is null)
);
create index adam_class_posts_calendar on public.adam_class_posts (academic_class_id, kind, due_on, starts_at);

create table public.adam_assessments (
  id uuid primary key default gen_random_uuid(),
  academic_class_id uuid not null references public.adam_classes(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  weight numeric(5,2) not null check (weight > 0 and weight <= 100),
  assessed_on date not null check (assessed_on between date '2000-01-01' and date '2100-12-31')
);
create unique index adam_assessment_name_per_class on public.adam_assessments (academic_class_id, lower(btrim(title)));
alter table public.adam_grades add column assessment_id uuid references public.adam_assessments(id) on delete restrict;
alter table public.adam_grades add constraint adam_one_score_per_assessment unique (course_id, assessment_id);

alter table public.adam_classes enable row level security;
alter table public.adam_class_posts enable row level security;
alter table public.adam_assessments enable row level security;
revoke all on public.adam_classes, public.adam_class_posts, public.adam_assessments from public, anon, authenticated;
grant select, insert on public.adam_classes, public.adam_assessments to authenticated;
grant select, insert, update, delete on public.adam_class_posts to authenticated;
grant all on public.adam_classes, public.adam_class_posts, public.adam_assessments to service_role;

create policy adam_classes_read on public.adam_classes for select to authenticated using (
  teacher_id = (select adam_private.teacher_id()) or id in (
    select c.academic_class_id from public.adam_courses c where c.user_id = (select adam_private.urp_user_id()) and c.assignment_active
  )
);
create policy adam_classes_create on public.adam_classes for insert to authenticated
  with check (teacher_id = (select adam_private.teacher_id()));
create policy adam_posts_read on public.adam_class_posts for select to authenticated
  using (academic_class_id in (select id from public.adam_classes));
create policy adam_posts_teacher on public.adam_class_posts for all to authenticated
  using (academic_class_id in (select id from public.adam_classes where teacher_id = (select adam_private.teacher_id())))
  with check (academic_class_id in (select id from public.adam_classes where teacher_id = (select adam_private.teacher_id())));
create policy adam_assessments_read on public.adam_assessments for select to authenticated
  using (academic_class_id in (select id from public.adam_classes));
create policy adam_assessments_teacher on public.adam_assessments for insert to authenticated
  with check (academic_class_id in (select id from public.adam_classes where teacher_id = (select adam_private.teacher_id())));

create function adam_private.check_class_enrollment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.academic_class_id is distinct from old.academic_class_id then
    raise exception 'La matrícula conserva su curso original.' using errcode = '23514';
  end if;
  if new.academic_class_id is not null then
    select name into new.course from public.adam_classes where id = new.academic_class_id and teacher_id = new.teacher_id;
    if not found then raise exception 'Curso no disponible.' using errcode = '42501'; end if;
    select round(sum(g.score * g.weight) / nullif(sum(g.weight), 0), 2) into new.grade
      from public.adam_courses c join public.adam_grades g on g.course_id = c.id
      where c.teacher_record_id = new.id and c.assignment_active and g.assessment_id is not null;
  end if;
  return new;
end;
$$;
revoke all on function adam_private.check_class_enrollment() from public, anon, authenticated;
create trigger adam_class_enrollment_check before insert or update on public.adam_teacher_records
  for each row execute function adam_private.check_class_enrollment();

create or replace function adam_private.sync_assignment(record_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  roster public.adam_teacher_records%rowtype;
  student_id uuid;
  course_row uuid;
  teacher_email text;
begin
  select * into roster from public.adam_teacher_records where id = record_id;
  if found then
    select id into student_id from auth.users where lower(email) = lower(roster.email) and email_confirmed_at is not null;
  end if;
  update public.adam_courses set assignment_active = false
    where teacher_record_id = record_id and assignment_active and user_id is distinct from student_id;
  if student_id is null then return; end if;
  select email into teacher_email from auth.users where id = roster.teacher_id;
  insert into public.adam_courses (user_id, name, teacher, teacher_record_id, assignment_active, academic_class_id)
    values (student_id, btrim(roster.course), left(coalesce(teacher_email, ''), 160), record_id, true, roster.academic_class_id)
    on conflict (teacher_record_id, user_id) do update
      set name = excluded.name, teacher = excluded.teacher, assignment_active = true, academic_class_id = excluded.academic_class_id
    returning id into course_row;
  if roster.academic_class_id is not null then return; end if;
  if roster.grade is null then
    delete from public.adam_grades where id = course_row and course_id = course_row;
  else
    insert into public.adam_grades (id, user_id, course_id, title, score, weight, assessed_on)
      values (course_row, student_id, course_row, 'Nota actual del docente', roster.grade, 100,
        (roster.updated_at at time zone 'America/Lima')::date)
      on conflict (id) do update set score = excluded.score, assessed_on = excluded.assessed_on
      where adam_grades.course_id = excluded.course_id and adam_grades.score is distinct from excluded.score;
  end if;
end;
$$;

create function adam_private.check_assessment_weight() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform id from public.adam_classes where id = new.academic_class_id for update;
  if (select coalesce(sum(weight), 0) from public.adam_assessments where academic_class_id = new.academic_class_id) + new.weight > 100 then
    raise exception 'ADAM_PESO_MAXIMO' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function adam_private.check_assessment_weight() from public, anon, authenticated;
create trigger adam_assessment_weight before insert on public.adam_assessments
  for each row execute function adam_private.check_assessment_weight();

create function public.adam_save_assessment_score(requested_assessment uuid, requested_record uuid, requested_score numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := adam_private.teacher_id();
  assessment public.adam_assessments%rowtype;
  enrollment public.adam_courses%rowtype;
  grade_id uuid;
begin
  if requested_score is null or requested_score not between 0 and 20 or requested_score <> round(requested_score, 2) then
    raise exception 'La nota debe estar entre 0 y 20, con hasta dos decimales.' using errcode = '22023';
  end if;
  select a.* into assessment from public.adam_assessments a join public.adam_classes c on c.id = a.academic_class_id
    where a.id = requested_assessment and c.teacher_id = actor;
  if not found then raise exception 'Evaluación no disponible.' using errcode = '42501'; end if;
  perform id from public.adam_teacher_records where id = requested_record and teacher_id = actor
    and academic_class_id = assessment.academic_class_id for update;
  if not found then raise exception 'Matrícula no disponible.' using errcode = '42501'; end if;
  select c.* into enrollment from public.adam_courses c
    where c.teacher_record_id = requested_record and c.academic_class_id = assessment.academic_class_id and c.assignment_active;
  if not found then raise exception 'El estudiante necesita una cuenta verificada.' using errcode = '22023'; end if;
  insert into public.adam_grades(user_id, course_id, title, score, weight, assessed_on, assessment_id)
    values (enrollment.user_id, enrollment.id, assessment.title, requested_score, assessment.weight, assessment.assessed_on, assessment.id)
    on conflict (course_id, assessment_id) do update set score = excluded.score
      where adam_grades.score is distinct from excluded.score
    returning id into grade_id;
  if grade_id is null then
    select id into grade_id from public.adam_grades where course_id = enrollment.id and assessment_id = assessment.id;
  else
    update public.adam_teacher_records set grade = requested_score where id = requested_record;
  end if;
  return grade_id;
end;
$$;

create function public.adam_attendance_for_student()
returns table(course_id uuid, sessions integer, absences integer, late integer, absence_threshold numeric)
language sql stable security definer set search_path = '' as $$
  select c.id, r.sessions, r.absences, r.late, coalesce(rules.absence_percent, 30) from public.adam_courses c
    join public.adam_teacher_records r on r.id = c.teacher_record_id
    left join public.adam_teacher_rules rules on rules.teacher_id = r.teacher_id
    where c.user_id = (select adam_private.urp_user_id()) and c.assignment_active;
$$;

create function public.adam_scores_for_teacher(requested_class uuid)
returns table(record_id uuid, assessment_id uuid, score numeric)
language sql stable security definer set search_path = '' as $$
  select r.id, g.assessment_id, g.score from public.adam_grades g
  join public.adam_courses c on c.id = g.course_id and c.assignment_active
  join public.adam_teacher_records r on r.id = c.teacher_record_id and r.academic_class_id = c.academic_class_id
  where r.academic_class_id = requested_class and r.teacher_id = (select adam_private.teacher_id()) and g.assessment_id is not null;
$$;

revoke all on function public.adam_save_assessment_score(uuid, uuid, numeric), public.adam_attendance_for_student(),
  public.adam_scores_for_teacher(uuid) from public, anon, authenticated;
grant execute on function public.adam_save_assessment_score(uuid, uuid, numeric), public.adam_attendance_for_student(),
  public.adam_scores_for_teacher(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.adam_class_posts, public.adam_assessments;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
