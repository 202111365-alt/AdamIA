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

  -- Los correos visibles del padrón ficticio son decorativos. La identidad de acceso permanece en email.
  insert into public.adam_teacher_records (teacher_id, name, email, course, grade, sessions, absences, late, display_email)
  select teacher_account, student_name, email, course, grade, sessions, absences, late, display_email
  from (values
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Matemática Discreta', 16, 10, 1, 0, null),
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Taller de Proyectos 2', 17, 10, 0, 1, null),
    ('Sebastian Madrid', '202411190@urp.edu.pe', 'Arquitectura y Evolución de Software', 18, 10, 0, 0, null),
    ('Lucía Torres', 'adamia.fixture.28e0177850144d1780897f6452784434@urp.edu.pe', 'Matemática Discreta', 15, 10, 1, 1, '202152813@urp.edu.pe'),
    ('Mateo Vargas', 'adamia.fixture.0f051f3203dd49b8aa33c986a3f64acca@urp.edu.pe', 'Matemática Discreta', 9, 10, 3, 1, '202248719@urp.edu.pe'),
    ('Camila Rojas', 'adamia.fixture.dba5929b9a8a4636ac570309aa35ed66@urp.edu.pe', 'Taller de Proyectos 2', 18, 10, 0, 0, '202376917@urp.edu.pe'),
    ('Diego Salazar', 'adamia.fixture.2c432332e501402499efddb4a0cc0ed8@urp.edu.pe', 'Taller de Proyectos 2', 12, 10, 2, 3, '202443512@urp.edu.pe'),
    ('Ana Fernández', 'adamia.fixture.86dfebb894474d7fa68ad73f41383e84@urp.edu.pe', 'Arquitectura y Evolución de Software', 17, 10, 1, 0, '202509657@urp.edu.pe'),
    ('Gabriel Castro', 'adamia.fixture.4ea8fc064cb64d7eae4923bd89dc93ac@urp.edu.pe', 'Arquitectura y Evolución de Software', 10, 10, 3, 2, '202194704@urp.edu.pe'),
    ('Valeria Mendoza', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c001@urp.edu.pe', 'Matemática Discreta', 6, 10, 4, 1, '202220977@urp.edu.pe'),
    ('Andrés Ponce', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c002@urp.edu.pe', 'Matemática Discreta', 7, 10, 1, 3, '202332107@urp.edu.pe'),
    ('Renata Silva', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c003@urp.edu.pe', 'Matemática Discreta', 10, 10, 3, 2, '202441070@urp.edu.pe'),
    ('Joaquín Rivas', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c004@urp.edu.pe', 'Matemática Discreta', 11, 10, 2, 0, '202568955@urp.edu.pe'),
    ('Daniela Luna', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c005@urp.edu.pe', 'Matemática Discreta', 12, 10, 1, 2, '202124950@urp.edu.pe'),
    ('Alonso Vera', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c006@urp.edu.pe', 'Matemática Discreta', 13, 10, 0, 3, '202293174@urp.edu.pe'),
    ('Mariana León', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c007@urp.edu.pe', 'Matemática Discreta', 14, 10, 2, 0, '202343721@urp.edu.pe'),
    ('Nicolás Campos', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c008@urp.edu.pe', 'Matemática Discreta', 15, 10, 1, 1, '202417817@urp.edu.pe'),
    ('Paula Salcedo', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c009@urp.edu.pe', 'Matemática Discreta', 17, 10, 0, 0, '202583120@urp.edu.pe'),
    ('Emilio Peña', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c010@urp.edu.pe', 'Matemática Discreta', 18, 10, 1, 0, '202102695@urp.edu.pe'),
    ('Sofía Navarro', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c011@urp.edu.pe', 'Matemática Discreta', 20, 10, 0, 1, '202276840@urp.edu.pe'),
    ('Martín Flores', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c101@urp.edu.pe', 'Taller de Proyectos 2', 5, 10, 4, 2, '202397560@urp.edu.pe'),
    ('Isabela Rubio', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c102@urp.edu.pe', 'Taller de Proyectos 2', 8, 10, 2, 4, '202458766@urp.edu.pe'),
    ('Bruno Espinoza', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c103@urp.edu.pe', 'Taller de Proyectos 2', 10, 10, 3, 1, '202549491@urp.edu.pe'),
    ('Julieta Arias', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c104@urp.edu.pe', 'Taller de Proyectos 2', 11, 10, 1, 1, '202105398@urp.edu.pe'),
    ('Adrián Mora', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c105@urp.edu.pe', 'Taller de Proyectos 2', 13, 10, 0, 1, '202295815@urp.edu.pe'),
    ('Fernanda Aguilar', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c106@urp.edu.pe', 'Taller de Proyectos 2', 14, 10, 2, 0, '202360700@urp.edu.pe'),
    ('Diego Cabrera', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c107@urp.edu.pe', 'Taller de Proyectos 2', 15, 10, 1, 2, '202496116@urp.edu.pe'),
    ('Micaela Vidal', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c108@urp.edu.pe', 'Taller de Proyectos 2', 16, 10, 0, 0, '202579881@urp.edu.pe'),
    ('Samuel Paz', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c109@urp.edu.pe', 'Taller de Proyectos 2', 17, 10, 1, 1, '202125470@urp.edu.pe'),
    ('Elena Reyes', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c110@urp.edu.pe', 'Taller de Proyectos 2', 19, 10, 0, 1, '202298530@urp.edu.pe'),
    ('Cristóbal Paredes', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c111@urp.edu.pe', 'Taller de Proyectos 2', 20, 10, 0, 0, '202362543@urp.edu.pe'),
    ('Natalia Ríos', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c201@urp.edu.pe', 'Arquitectura y Evolución de Software', 6, 10, 5, 1, '202486955@urp.edu.pe'),
    ('Álvaro Suárez', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c202@urp.edu.pe', 'Arquitectura y Evolución de Software', 8, 10, 2, 3, '202538916@urp.edu.pe'),
    ('Ximena Ortiz', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c203@urp.edu.pe', 'Arquitectura y Evolución de Software', 9, 10, 3, 0, '202136348@urp.edu.pe'),
    ('Marco Fuentes', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c204@urp.edu.pe', 'Arquitectura y Evolución de Software', 11, 10, 1, 2, '202248334@urp.edu.pe'),
    ('Carolina Romero', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c205@urp.edu.pe', 'Arquitectura y Evolución de Software', 13, 10, 3, 0, '202345862@urp.edu.pe'),
    ('Esteban Núñez', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c206@urp.edu.pe', 'Arquitectura y Evolución de Software', 14, 10, 1, 0, '202499636@urp.edu.pe'),
    ('Luciana Gil', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c207@urp.edu.pe', 'Arquitectura y Evolución de Software', 15, 10, 0, 2, '202597414@urp.edu.pe'),
    ('Rodrigo Molina', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c208@urp.edu.pe', 'Arquitectura y Evolución de Software', 16, 10, 1, 1, '202125162@urp.edu.pe'),
    ('Antonella Flores', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c209@urp.edu.pe', 'Arquitectura y Evolución de Software', 18, 10, 0, 0, '202288044@urp.edu.pe'),
    ('Sebastián Reyes', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c210@urp.edu.pe', 'Arquitectura y Evolución de Software', 19, 10, 1, 0, '202321004@urp.edu.pe'),
    ('Victoria Acosta', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c211@urp.edu.pe', 'Arquitectura y Evolución de Software', 20, 10, 0, 0, '202401440@urp.edu.pe')
  ) as roster(student_name, email, course, grade, sessions, absences, late, display_email)
  on conflict (teacher_id, lower(email), lower(trim(course))) do update
    set display_email = excluded.display_email,
        name = regexp_replace(adam_teacher_records.name, ' [(]ejemplo[)]$', '')
  where excluded.display_email is not null and (
    adam_teacher_records.display_email is distinct from excluded.display_email
    or adam_teacher_records.name like '% (ejemplo)'
  );

  -- El compañero accede con su propio correo institucional y puede recibir los cursos cuando esté verificado.
  insert into public.adam_teacher_records (teacher_id, name, email, course, grade, sessions, absences, late)
  select teacher_account, left(coalesce(
    nullif(btrim(p.name), ''),
    nullif(btrim(to_jsonb(u)->'raw_user_meta_data'->>'full_name'), ''),
    'Estudiante 202111365'
  ), 120), '202111365@urp.edu.pe', course.name, null, 0, 0, 0
  from (values ('Matemática Discreta'), ('Taller de Proyectos 2'), ('Arquitectura y Evolución de Software')) as course(name)
  left join auth.users u on lower(u.email) = '202111365@urp.edu.pe'
  left join public.adam_preferences p on p.user_id = u.id
  on conflict (teacher_id, lower(email), lower(trim(course))) do nothing;
end;
$$;

commit;
