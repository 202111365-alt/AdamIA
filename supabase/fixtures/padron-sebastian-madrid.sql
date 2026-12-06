-- Ejecutar desde el SQL Editor después de aplicar las migraciones del proyecto.
-- Authentication debe contener las dos cuentas indicadas.
-- Se puede cargar antes de verificar al docente. El acceso sigue requiriendo el correo verificado.
begin;

do $$
declare
  teacher_account uuid;
  student_account uuid;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'adam_courses' and column_name = 'assignment_active'
  ) then
    raise exception 'Primero aplica 20261205000100_adam_asignaciones.sql y las migraciones pendientes anteriores.';
  end if;

  select id into teacher_account from auth.users
    where lower(email) = '202411192@urp.edu.pe'
      and (banned_until is null or banned_until <= now());
  if teacher_account is null then
    raise exception 'La cuenta docente 202411192@urp.edu.pe debe existir y estar habilitada en Authentication.';
  end if;

  select id into student_account from auth.users where lower(email) = '202411190@urp.edu.pe';
  if student_account is null then
    raise exception 'Primero crea la cuenta 202411190@urp.edu.pe en Authentication.';
  end if;

  insert into public.adam_teachers (user_id) values (teacher_account)
    on conflict (user_id) do nothing;

  insert into public.adam_preferences (user_id, name) values (student_account, 'Sebastian Madrid')
    on conflict (user_id) do update set name = excluded.name
    where btrim(adam_preferences.name) = '';

  -- Las cuentas de ejemplo son filas del padrón. No se crean usuarios de Auth ni se envían correos.
  insert into public.adam_teacher_records (teacher_id, name, email, course, grade, sessions, absences, late)
  select teacher_account, student_name, email, course, grade, sessions, absences, late
  from (values
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Matemática Discreta', 16, 10, 1, 0),
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Taller de Proyectos 2', 17, 10, 0, 1),
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Arquitectura y Evolución de Software', 18, 10, 0, 0),
    ('Lucía Torres (ejemplo)', 'adamia.fixture.28e0177850144d1780897f6452784434@urp.edu.pe', 'Matemática Discreta', 15, 10, 1, 1),
    ('Mateo Vargas (ejemplo)', 'adamia.fixture.0f051f3203dd49b8aa33c986a3f64acca@urp.edu.pe', 'Matemática Discreta', 9, 10, 3, 1),
    ('Camila Rojas (ejemplo)', 'adamia.fixture.dba5929b9a8a4636ac570309aa35ed66@urp.edu.pe', 'Taller de Proyectos 2', 18, 10, 0, 0),
    ('Diego Salazar (ejemplo)', 'adamia.fixture.2c432332e501402499efddb4a0cc0ed8@urp.edu.pe', 'Taller de Proyectos 2', 12, 10, 2, 3),
    ('Ana Fernández (ejemplo)', 'adamia.fixture.86dfebb894474d7fa68ad73f41383e84@urp.edu.pe', 'Arquitectura y Evolución de Software', 17, 10, 1, 0),
    ('Gabriel Castro (ejemplo)', 'adamia.fixture.4ea8fc064cb64d7eae4923bd89dc93ac@urp.edu.pe', 'Arquitectura y Evolución de Software', 10, 10, 3, 2)
  ) as roster(student_name, email, course, grade, sessions, absences, late)
    on conflict (teacher_id, lower(email), lower(trim(course))) do nothing;
end;
$$;

commit;
