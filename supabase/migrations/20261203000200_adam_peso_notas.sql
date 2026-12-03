begin;

create function adam_private.limit_grade_weight()
returns trigger
language plpgsql
set search_path = ''
as $$
declare current_weight numeric;
begin
  perform id from public.adam_courses
    where id = new.course_id and user_id = new.user_id for update;
  if not found then raise exception 'Curso no disponible.' using errcode = '23503'; end if;
  select coalesce(sum(weight), 0) into current_weight from public.adam_grades
    where user_id = new.user_id and course_id = new.course_id and id <> new.id;
  if current_weight + new.weight > 100 then
    raise exception 'ADAM_PESO_MAXIMO' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function adam_private.limit_grade_weight() from public;
create trigger adam_grade_weights before insert or update of weight, course_id on public.adam_grades
for each row execute function adam_private.limit_grade_weight();

commit;
