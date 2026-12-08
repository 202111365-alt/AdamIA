begin;

create function public.adam_remove_assessment_score(
  requested_assessment uuid, requested_record uuid, expected_score numeric
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  class_id uuid;
  current_score numeric;
begin
  -- Serialize with saves for this roster entry and scope the assessment to its teacher and class.
  select a.academic_class_id into class_id
  from public.adam_teacher_records r
  join public.adam_assessments a on a.academic_class_id = r.academic_class_id
  where r.id = requested_record and a.id = requested_assessment
    and r.teacher_id = (select adam_private.teacher_id())
  for update of r;
  if not found then raise exception 'Evaluación o matrícula no disponible.' using errcode = '42501'; end if;

  select s.score into current_score
  from adam_private.assessment_scores_for_record(requested_record) s
  where s.assessment_id = requested_assessment;
  if not found then return false; end if;
  if current_score is distinct from expected_score then
    raise exception 'La calificación cambió. Actualiza la ficha antes de quitarla.' using errcode = '22023';
  end if;

  delete from public.adam_grades g using public.adam_courses c
  where c.teacher_record_id = requested_record and c.academic_class_id = class_id and c.assignment_active
    and g.course_id = c.id and g.user_id = c.user_id and g.assessment_id = requested_assessment;
  -- Discard the same assessment's fallback so it cannot reappear in the teacher projection.
  delete from adam_private.roster_assessment_scores
  where record_id = requested_record and assessment_id = requested_assessment;

  -- Existing roster triggers recalculate the average and update the student's Realtime course row.
  update public.adam_teacher_records set grade = null where id = requested_record;
  return true;
end;
$$;

revoke all on function public.adam_remove_assessment_score(uuid, uuid, numeric) from public, anon;
grant execute on function public.adam_remove_assessment_score(uuid, uuid, numeric) to authenticated;

commit;
