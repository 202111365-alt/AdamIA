begin;

create or replace function public.adam_save_assessment_score(requested_assessment uuid, requested_record uuid, requested_score numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := adam_private.teacher_id();
  assessment public.adam_assessments%rowtype;
  enrollment public.adam_courses%rowtype;
  grade_id uuid;
  previous_score numeric;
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

  -- The roster lock serializes grade changes. Edit the existing grade without reapplying its weight.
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

  update public.adam_teacher_records set grade = requested_score where id = requested_record;
  return grade_id;
end;
$$;

commit;
