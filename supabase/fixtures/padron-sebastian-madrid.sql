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
    ('Gabriel Castro (ejemplo)', 'adamia.fixture.4ea8fc064cb64d7eae4923bd89dc93ac@urp.edu.pe', 'Arquitectura y Evolución de Software', 10, 10, 3, 2),
    ('Valeria Mendoza (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c001@urp.edu.pe', 'Matemática Discreta', 6, 10, 4, 1),
    ('Andrés Ponce (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c002@urp.edu.pe', 'Matemática Discreta', 7, 10, 1, 3),
    ('Renata Silva (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c003@urp.edu.pe', 'Matemática Discreta', 10, 10, 3, 2),
    ('Joaquín Rivas (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c004@urp.edu.pe', 'Matemática Discreta', 11, 10, 2, 0),
    ('Daniela Luna (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c005@urp.edu.pe', 'Matemática Discreta', 12, 10, 1, 2),
    ('Alonso Vera (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c006@urp.edu.pe', 'Matemática Discreta', 13, 10, 0, 3),
    ('Mariana León (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c007@urp.edu.pe', 'Matemática Discreta', 14, 10, 2, 0),
    ('Nicolás Campos (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c008@urp.edu.pe', 'Matemática Discreta', 15, 10, 1, 1),
    ('Paula Salcedo (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c009@urp.edu.pe', 'Matemática Discreta', 17, 10, 0, 0),
    ('Emilio Peña (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c010@urp.edu.pe', 'Matemática Discreta', 18, 10, 1, 0),
    ('Sofía Navarro (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c011@urp.edu.pe', 'Matemática Discreta', 20, 10, 0, 1),
    ('Martín Flores (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c101@urp.edu.pe', 'Taller de Proyectos 2', 5, 10, 4, 2),
    ('Isabela Rubio (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c102@urp.edu.pe', 'Taller de Proyectos 2', 8, 10, 2, 4),
    ('Bruno Espinoza (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c103@urp.edu.pe', 'Taller de Proyectos 2', 10, 10, 3, 1),
    ('Julieta Arias (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c104@urp.edu.pe', 'Taller de Proyectos 2', 11, 10, 1, 1),
    ('Adrián Mora (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c105@urp.edu.pe', 'Taller de Proyectos 2', 13, 10, 0, 1),
    ('Fernanda Aguilar (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c106@urp.edu.pe', 'Taller de Proyectos 2', 14, 10, 2, 0),
    ('Diego Cabrera (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c107@urp.edu.pe', 'Taller de Proyectos 2', 15, 10, 1, 2),
    ('Micaela Vidal (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c108@urp.edu.pe', 'Taller de Proyectos 2', 16, 10, 0, 0),
    ('Samuel Paz (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c109@urp.edu.pe', 'Taller de Proyectos 2', 17, 10, 1, 1),
    ('Elena Reyes (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c110@urp.edu.pe', 'Taller de Proyectos 2', 19, 10, 0, 1),
    ('Cristóbal Paredes (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c111@urp.edu.pe', 'Taller de Proyectos 2', 20, 10, 0, 0),
    ('Natalia Ríos (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c201@urp.edu.pe', 'Arquitectura y Evolución de Software', 6, 10, 5, 1),
    ('Álvaro Suárez (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c202@urp.edu.pe', 'Arquitectura y Evolución de Software', 8, 10, 2, 3),
    ('Ximena Ortiz (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c203@urp.edu.pe', 'Arquitectura y Evolución de Software', 9, 10, 3, 0),
    ('Marco Fuentes (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c204@urp.edu.pe', 'Arquitectura y Evolución de Software', 11, 10, 1, 2),
    ('Carolina Romero (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c205@urp.edu.pe', 'Arquitectura y Evolución de Software', 13, 10, 3, 0),
    ('Esteban Núñez (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c206@urp.edu.pe', 'Arquitectura y Evolución de Software', 14, 10, 1, 0),
    ('Luciana Gil (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c207@urp.edu.pe', 'Arquitectura y Evolución de Software', 15, 10, 0, 2),
    ('Rodrigo Molina (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c208@urp.edu.pe', 'Arquitectura y Evolución de Software', 16, 10, 1, 1),
    ('Antonella Flores (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c209@urp.edu.pe', 'Arquitectura y Evolución de Software', 18, 10, 0, 0),
    ('Sebastián Reyes (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c210@urp.edu.pe', 'Arquitectura y Evolución de Software', 19, 10, 1, 0),
    ('Victoria Acosta (ejemplo)', 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c211@urp.edu.pe', 'Arquitectura y Evolución de Software', 20, 10, 0, 0)
  ) as roster(student_name, email, course, grade, sessions, absences, late)
    on conflict (teacher_id, lower(email), lower(trim(course))) do nothing;
end;
$$;

commit;
