begin;

-- Docentes autorizados por el administrador. El navegador no puede asignar roles.
create table public.adam_teachers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.adam_teachers enable row level security;
create policy teacher_own_membership on public.adam_teachers for select to authenticated
  using (user_id = (select adam_private.urp_user_id()));
revoke all on public.adam_teachers from public, anon, authenticated;
grant select on public.adam_teachers to authenticated;

create function adam_private.teacher_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.adam_teachers where user_id = (select adam_private.urp_user_id());
$$;
revoke all on function adam_private.teacher_id() from public;
grant execute on function adam_private.teacher_id() to authenticated;

create table public.adam_teacher_rules (
  teacher_id uuid primary key default auth.uid() references public.adam_teachers(user_id) on delete cascade,
  min_grade numeric not null default 11 check (min_grade between 0 and 20),
  absence_percent numeric not null default 30 check (absence_percent > 0 and absence_percent <= 100),
  late_limit integer not null default 3 check (late_limit between 1 and 100)
);
create table public.adam_teacher_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.adam_teachers(user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@urp[.]edu[.]pe$'),
  course text not null check (char_length(trim(course)) between 1 and 120),
  grade numeric check (grade between 0 and 20),
  sessions integer not null default 0 check (sessions between 0 and 1000),
  absences integer not null default 0 check (absences between 0 and 1000),
  late integer not null default 0 check (late between 0 and 1000),
  updated_at timestamptz not null default now(),
  check (absences + late <= sessions),
  unique (id, teacher_id)
);
create unique index adam_teacher_student_course on public.adam_teacher_records(teacher_id, lower(email), lower(trim(course)));
create table public.adam_teacher_alerts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.adam_teachers(user_id) on delete cascade,
  record_id uuid not null unique,
  level text not null check (level in ('alto', 'medio', 'bajo')),
  reasons text[] not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'en_seguimiento', 'resuelto')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (record_id, teacher_id) references public.adam_teacher_records(id, teacher_id) on delete cascade,
  unique (id, teacher_id)
);
create table public.adam_teacher_followups (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.adam_teachers(user_id) on delete cascade,
  alert_id uuid not null,
  comment text not null check (char_length(trim(comment)) between 1 and 2000),
  action text not null check (char_length(trim(action)) between 1 and 2000),
  due_on date,
  status text not null check (status in ('pendiente', 'en_seguimiento', 'resuelto')),
  created_at timestamptz not null default now(),
  foreign key (alert_id, teacher_id) references public.adam_teacher_alerts(id, teacher_id) on delete cascade
);
create index adam_teacher_alert_inbox on public.adam_teacher_alerts(teacher_id, status, updated_at desc);
create index adam_teacher_followup_history on public.adam_teacher_followups(teacher_id, created_at desc);

alter table public.adam_teacher_rules enable row level security;
alter table public.adam_teacher_records enable row level security;
alter table public.adam_teacher_alerts enable row level security;
alter table public.adam_teacher_followups enable row level security;
create policy teacher_rules on public.adam_teacher_rules for all to authenticated
  using (teacher_id = (select adam_private.teacher_id())) with check (teacher_id = (select adam_private.teacher_id()));
create policy teacher_records on public.adam_teacher_records for all to authenticated
  using (teacher_id = (select adam_private.teacher_id())) with check (teacher_id = (select adam_private.teacher_id()));
create policy teacher_alerts_read on public.adam_teacher_alerts for select to authenticated
  using (teacher_id = (select adam_private.teacher_id()));
create policy teacher_followups_read on public.adam_teacher_followups for select to authenticated
  using (teacher_id = (select adam_private.teacher_id()));
revoke all on public.adam_teacher_rules, public.adam_teacher_records, public.adam_teacher_alerts, public.adam_teacher_followups from anon, authenticated;
grant select, insert, update on public.adam_teacher_rules, public.adam_teacher_records to authenticated;
grant select on public.adam_teacher_alerts, public.adam_teacher_followups to authenticated;
grant all on public.adam_teachers, public.adam_teacher_rules, public.adam_teacher_records, public.adam_teacher_alerts, public.adam_teacher_followups to service_role;

-- El análisis se ejecuta en servidor incluso si se omite la interfaz.
create function adam_private.analyze_teacher_record(requested_record uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  student public.adam_teacher_records%rowtype;
  rules public.adam_teacher_rules%rowtype;
  reasons text[] := '{}';
  risk text;
begin
  select * into student from public.adam_teacher_records where id = requested_record for update;
  if not found then return; end if;
  select * into rules from public.adam_teacher_rules where teacher_id = student.teacher_id;
  if student.grade < coalesce(rules.min_grade, 11) then reasons := array_append(reasons, 'Nota por debajo del mínimo'); end if;
  if student.sessions > 0 and student.absences * 100.0 / student.sessions >= coalesce(rules.absence_percent, 30)
    then reasons := array_append(reasons, 'Porcentaje de faltas elevado'); end if;
  if student.late >= coalesce(rules.late_limit, 3) then reasons := array_append(reasons, 'Tardanzas recurrentes'); end if;
  risk := case when cardinality(reasons) >= 2 then 'alto' when cardinality(reasons) = 1 then 'medio' else 'bajo' end;
  if risk = 'bajo' then
    update public.adam_teacher_alerts set level = risk, reasons = '{}', status = 'resuelto', updated_at = now()
    where record_id = student.id and (level <> 'bajo' or status <> 'resuelto');
    return;
  end if;
  insert into public.adam_teacher_alerts(teacher_id, record_id, level, reasons)
    values (student.teacher_id, student.id, risk, reasons)
  on conflict (record_id) do update set level = excluded.level, reasons = excluded.reasons, status = 'pendiente', updated_at = now()
    where adam_teacher_alerts.level is distinct from excluded.level or adam_teacher_alerts.reasons is distinct from excluded.reasons;
end;
$$;
revoke all on function adam_private.analyze_teacher_record(uuid) from public, anon, authenticated;

create function adam_private.teacher_record_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform adam_private.analyze_teacher_record(new.id);
  return new;
end;
$$;
create trigger adam_teacher_record_analysis after insert or update of grade, sessions, absences, late on public.adam_teacher_records
  for each row execute function adam_private.teacher_record_changed();

create function adam_private.teacher_record_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger adam_teacher_record_stamp before update on public.adam_teacher_records
  for each row execute function adam_private.teacher_record_stamp();

create function adam_private.teacher_rules_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare record_id uuid;
begin
  for record_id in select id from public.adam_teacher_records where teacher_id = new.teacher_id order by id loop
    perform adam_private.analyze_teacher_record(record_id);
  end loop;
  return new;
end;
$$;
create trigger adam_teacher_rules_analysis after insert or update on public.adam_teacher_rules
  for each row execute function adam_private.teacher_rules_changed();
revoke all on function adam_private.teacher_record_changed(), adam_private.teacher_record_stamp(), adam_private.teacher_rules_changed() from public, anon, authenticated;

-- Comentario, intervención y cambio de estado se guardan en una sola transacción.
create function public.adam_teacher_add_followup(requested_alert uuid, comment_text text, action_text text, due_date date, next_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := adam_private.teacher_id(); entry_id uuid; risk text;
begin
  if owner_id is null then raise exception 'ADAM_DOCENTE_NO_AUTORIZADO' using errcode = '42501'; end if;
  select level into risk from public.adam_teacher_alerts where id = requested_alert and teacher_id = owner_id for update;
  if not found then raise exception 'ADAM_ALERTA_NO_DISPONIBLE' using errcode = '42501'; end if;
  if risk = 'bajo' and next_status <> 'resuelto' then raise exception 'ADAM_RIESGO_RESUELTO' using errcode = '22023'; end if;
  insert into public.adam_teacher_followups(teacher_id, alert_id, comment, action, due_on, status)
    values (owner_id, requested_alert, trim(comment_text), trim(action_text), due_date, next_status) returning id into entry_id;
  update public.adam_teacher_alerts set status = next_status, updated_at = now() where id = requested_alert;
  return entry_id;
end;
$$;
revoke all on function public.adam_teacher_add_followup(uuid, text, text, date, text) from public, anon;
grant execute on function public.adam_teacher_add_followup(uuid, text, text, date, text) to authenticated;

commit;
