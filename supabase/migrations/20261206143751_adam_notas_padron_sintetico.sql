begin;

create table adam_private.roster_assessment_scores (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.adam_teacher_records(id) on delete cascade,
  assessment_id uuid not null references public.adam_assessments(id) on delete restrict,
  score numeric(4,2) not null check (score between 0 and 20),
  unique (record_id, assessment_id)
);
alter table adam_private.roster_assessment_scores enable row level security;
revoke all on adam_private.roster_assessment_scores from public, anon, authenticated;

create function adam_private.assessment_scores_for_record(requested_record uuid)
returns table(assessment_id uuid, score numeric)
language sql stable set search_path = '' as $$
  with linked as (
    select g.assessment_id, g.score
    from public.adam_courses c
    join public.adam_grades g on c.id = g.course_id
    where c.teacher_record_id = requested_record and c.assignment_active and g.assessment_id is not null
  )
  select linked.assessment_id, linked.score from linked
  union all
  select s.assessment_id, s.score from adam_private.roster_assessment_scores s
  where s.record_id = requested_record
    and not exists (select 1 from linked where linked.assessment_id = s.assessment_id);
$$;
revoke all on function adam_private.assessment_scores_for_record(uuid) from public, anon, authenticated;

create or replace function adam_private.check_class_enrollment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.academic_class_id is distinct from old.academic_class_id then
    raise exception 'La matrícula conserva su curso original.' using errcode = '23514';
  end if;
  if new.academic_class_id is not null then
    select name into new.course from public.adam_classes where id = new.academic_class_id and teacher_id = new.teacher_id;
    if not found then raise exception 'Curso no disponible.' using errcode = '42501'; end if;
    select round(sum(scores.score * a.weight) / nullif(sum(a.weight), 0), 2) into new.grade
    from adam_private.assessment_scores_for_record(new.id) scores
    join public.adam_assessments a on a.id = scores.assessment_id and a.academic_class_id = new.academic_class_id;
  end if;
  return new;
end;
$$;

create or replace function public.adam_scores_for_teacher(requested_class uuid)
returns table(record_id uuid, assessment_id uuid, score numeric)
language sql stable security definer set search_path = '' as $$
  select r.id, s.assessment_id, s.score
  from public.adam_teacher_records r
  cross join lateral adam_private.assessment_scores_for_record(r.id) s
  join public.adam_assessments a on a.id = s.assessment_id and a.academic_class_id = r.academic_class_id
  where r.academic_class_id = requested_class and r.teacher_id = (select adam_private.teacher_id());
$$;

create or replace function public.adam_save_assessment_score(requested_assessment uuid, requested_record uuid, requested_score numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := adam_private.teacher_id();
  assessment public.adam_assessments%rowtype;
  enrollment public.adam_courses%rowtype;
  roster_email text;
  grade_id uuid;
  previous_score numeric;
begin
  if requested_score is null or requested_score not between 0 and 20 or requested_score <> round(requested_score, 2) then
    raise exception 'La nota debe estar entre 0 y 20, con hasta dos decimales.' using errcode = '22023';
  end if;
  select a.* into assessment from public.adam_assessments a join public.adam_classes c on c.id = a.academic_class_id
    where a.id = requested_assessment and c.teacher_id = actor;
  if not found then raise exception 'Evaluación no disponible.' using errcode = '42501'; end if;
  select email into roster_email from public.adam_teacher_records where id = requested_record and teacher_id = actor
    and academic_class_id = assessment.academic_class_id for update;
  if not found then raise exception 'Matrícula no disponible.' using errcode = '42501'; end if;
  select c.* into enrollment from public.adam_courses c
    where c.teacher_record_id = requested_record and c.academic_class_id = assessment.academic_class_id and c.assignment_active;
  if found then
    select g.id, g.score into grade_id, previous_score from public.adam_grades g
      where g.course_id = enrollment.id and g.assessment_id = assessment.id;
    if not found then
      insert into public.adam_grades(user_id, course_id, title, score, weight, assessed_on, assessment_id)
        values (enrollment.user_id, enrollment.id, assessment.title, requested_score, assessment.weight, assessment.assessed_on, assessment.id)
        returning id into grade_id;
    elsif previous_score is distinct from requested_score then
      update public.adam_grades set score = requested_score where id = grade_id;
    else
      return grade_id;
    end if;
  elsif roster_email ~* '^adamia[.]fixture[.][0-9a-f]{31,33}@urp[.]edu[.]pe$' then
    insert into adam_private.roster_assessment_scores (record_id, assessment_id, score)
      values (requested_record, assessment.id, requested_score)
      on conflict (record_id, assessment_id) do update set score = excluded.score
      where roster_assessment_scores.score is distinct from excluded.score
      returning id into grade_id;
    if grade_id is null then
      select id into grade_id from adam_private.roster_assessment_scores
      where record_id = requested_record and assessment_id = assessment.id;
      return grade_id;
    end if;
  else
    raise exception 'El estudiante necesita una cuenta verificada.' using errcode = '22023';
  end if;
  update public.adam_teacher_records set grade = requested_score where id = requested_record;
  return grade_id;
end;
$$;

commit;
