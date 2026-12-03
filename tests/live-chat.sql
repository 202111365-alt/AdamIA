do $$
declare
  first_student uuid := gen_random_uuid();
  second_student uuid := gen_random_uuid();
  first_course uuid := gen_random_uuid();
  second_course uuid := gen_random_uuid();
  outcome record;
begin
  begin
    insert into auth.users(id, email, email_confirmed_at) values
      (first_student, 'adamia.qa.' || first_student || '@urp.edu.pe', now()),
      (second_student, 'adamia.qa.' || second_student || '@urp.edu.pe', now());
    insert into public.adam_courses(id, user_id, name, passing_grade) values
      (first_course, first_student, 'Cálculo de QA', 12),
      (second_course, second_student, 'Estadística de QA', 13);
    insert into public.adam_grades(user_id, course_id, title, score, weight, assessed_on) values
      (first_student, first_course, 'Parcial', 15, 40, current_date),
      (first_student, first_course, 'Práctica', 13, 20, current_date);

    perform set_config('request.jwt.claim.sub', first_student::text, true);
    set local role authenticated;
    insert into public.adam_study_memory values (first_student, 'Repaso el martes 25 minutos.');
    if (select study_context from public.adam_study_memory) is distinct from 'Repaso el martes 25 minutos.' then
      raise exception 'El estudiante no pudo leer su memoria.';
    end if;
    select * into strict outcome from public.adam_chat_outcomes(array[first_course, second_course]);
    if outcome.course_id <> first_course or outcome.goal <> 12 or outcome.weight <> 60
      or outcome.contribution <> 8.6
      or round((outcome.goal - outcome.contribution) * 100 / (100 - outcome.weight), 2) <> 8.5 then
      raise exception 'El contexto académico o la proyección ponderada no coincide.';
    end if;

    perform set_config('request.jwt.claim.sub', second_student::text, true);
    if exists (select 1 from public.adam_study_memory)
      or exists (select 1 from public.adam_chat_outcomes(array[first_course])) then
      raise exception 'La segunda cuenta obtuvo datos ajenos.';
    end if;
    insert into public.adam_study_memory values (second_student, 'Prefiero ejemplos de estadística.');
    if (select study_context from public.adam_study_memory) is distinct from 'Prefiero ejemplos de estadística.' then
      raise exception 'La segunda cuenta no pudo leer su propia memoria.';
    end if;

    -- Un subbloque con excepción revierte los registros sintéticos y el rol antes de salir.
    raise sqlstate 'PQA00';
  exception when sqlstate 'PQA00' then
    null;
  end;
end
$$;

select true as memoria_aislada, true as contexto_aislado, 8.5 as nota_minima, true as registros_revertidos;
