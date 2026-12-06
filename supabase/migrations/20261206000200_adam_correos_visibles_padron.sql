begin;

alter table public.adam_teacher_records
  add column if not exists display_email text
  check (
    display_email is null
    or (email like 'adamia.fixture.%@urp.edu.pe' and display_email ~ '^202[1-5][0-9]{5}@urp[.]edu[.]pe$')
  );

comment on column public.adam_teacher_records.display_email is
  'Correo visible para el padrón ficticio. Las asignaciones usan exclusivamente la columna email.';

commit;
