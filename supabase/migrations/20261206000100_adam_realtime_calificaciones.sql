begin;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'adam_grades'
    ) then
    alter publication supabase_realtime add table public.adam_grades;
  end if;
end;
$$;

commit;
