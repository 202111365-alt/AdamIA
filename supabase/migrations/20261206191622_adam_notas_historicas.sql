begin;

-- La antigua nota global puede conservarse como historial al enlazar el curso.
alter table public.adam_grades drop constraint adam_grades_weight_check;
alter table public.adam_grades add constraint adam_grades_weight_check check (
  (weight > 0 and weight <= 100)
  or (weight = 0 and assessment_id is null and id = course_id)
);

commit;
