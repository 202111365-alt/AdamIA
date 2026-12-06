-- Ejecutar en el SQL Editor después de la migración de notas históricas.
begin;

do $$
declare
  student_email constant text := '202411190@urp.edu.pe';
  teacher_email constant text := '202411192@urp.edu.pe';
  student_id uuid;
  target_teacher_id uuid;
  student_name text;
begin
  select u.id, coalesce(nullif(btrim(p.name), ''), 'Sebastian Madrid')
    into strict student_id, student_name
    from auth.users u left join public.adam_preferences p on p.user_id = u.id
    where lower(u.email) = student_email and u.email_confirmed_at is not null;

  select t.user_id into strict target_teacher_id
    from public.adam_teachers t join auth.users u on u.id = t.user_id
    where lower(u.email) = teacher_email;

  -- La conversión mantiene los IDs del padrón y del curso del estudiante.
  if exists (
    select 1 from public.adam_teacher_records r
    join public.adam_classes c on c.teacher_id = r.teacher_id and lower(btrim(c.name)) = lower(btrim(r.course))
    where c.teacher_id = target_teacher_id and lower(r.email) = student_email and r.academic_class_id is null
  ) then
    alter table public.adam_teacher_records disable trigger adam_class_enrollment_check;
    update public.adam_teacher_records r
      set academic_class_id = c.id, course = c.name, grade = null
      from public.adam_classes c
      where c.teacher_id = target_teacher_id and r.teacher_id = c.teacher_id and lower(r.email) = student_email
        and r.academic_class_id is null and lower(btrim(r.course)) = lower(btrim(c.name));
    alter table public.adam_teacher_records enable trigger adam_class_enrollment_check;
  end if;

  update public.adam_grades g
    set title = 'Nota histórica del docente', weight = 0
    from public.adam_courses m join public.adam_teacher_records r on r.id = m.teacher_record_id
    where g.course_id = m.id and g.id = m.id and g.user_id = student_id and g.assessment_id is null
      and r.teacher_id = target_teacher_id and lower(r.email) = student_email and m.academic_class_id is not null
      and g.weight > 0;

  insert into public.adam_teacher_records (teacher_id, academic_class_id, name, email, course)
    select c.teacher_id, c.id, left(student_name, 120), student_email, c.name
    from public.adam_classes c where c.teacher_id = target_teacher_id
    on conflict (teacher_id, lower(email), lower(btrim(course))) do nothing;

  if not exists (select 1 from public.adam_classes c where c.teacher_id = target_teacher_id)
    or exists (
      select 1 from public.adam_classes c where c.teacher_id = target_teacher_id and not exists (
        select 1 from public.adam_courses m
        where m.academic_class_id = c.id and m.user_id = student_id and m.assignment_active
      )
    )
  then
    raise exception 'Faltan matrículas activas en los cursos compartidos del docente.';
  end if;
end;
$$;

commit;
