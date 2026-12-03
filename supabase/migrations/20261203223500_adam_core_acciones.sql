begin;

create table public.adam_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  content text not null check (char_length(btrim(content)) between 1 and 1200)
);
create unique index adam_memories_owner_title on public.adam_memories(user_id, lower(btrim(title)));
alter table public.adam_memories enable row level security;
revoke all on public.adam_memories from public, anon, authenticated;
grant select, insert, update, delete on public.adam_memories to authenticated, service_role;
create policy access_own on public.adam_memories for all to authenticated
  using ((select adam_private.urp_user_id()) = user_id)
  with check ((select adam_private.urp_user_id()) = user_id);

alter table public.adam_chat_proposals drop constraint adam_chat_proposals_kind_check;
alter table public.adam_chat_proposals add constraint adam_chat_proposals_kind_check
  check (kind in ('task.create', 'grade.update', 'core.batch'));

create function adam_private.apply_core_action(owner_id uuid, action jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  entity text := action->>'entity';
  operation text := action->>'operation';
  target uuid := (action->>'id')::uuid;
  data jsonb := action->'data';
  previous jsonb := action->'before';
  relation text;
  allowed text[];
  columns text;
  values_sql text;
  assignments text;
  affected integer;
begin
  -- All identifiers come from these fixed tables and column allowlists.
  case entity
    when 'course' then relation := 'adam_courses'; allowed := array['name','teacher','color','favorite','description','units','passing_grade'];
    when 'task' then relation := 'adam_tasks'; allowed := array['course_id','title','due','priority','status','progress'];
    when 'event' then relation := 'adam_events'; allowed := array['course_id','title','date','time','type'];
    when 'grade' then relation := 'adam_grades'; allowed := array['course_id','title','score','weight','assessed_on'];
    when 'reminder' then relation := 'adam_reminders'; allowed := array['task_id','remind_at','dismissed_at'];
    when 'resource' then relation := 'adam_resources'; allowed := array['course_id','title','type','favorite','url','content'];
    when 'study' then relation := 'adam_study_sessions'; allowed := array['date','minutes'];
    when 'memory' then relation := 'adam_memories'; allowed := array['title','content'];
    else raise sqlstate '22023';
  end case;
  if operation is null or operation not in ('create','update','delete') or target is null or owner_id is null then
    raise sqlstate '22023';
  end if;
  if operation <> 'create' and jsonb_typeof(previous) is distinct from 'object' then raise sqlstate '22023'; end if;
  if operation <> 'delete' then
    if jsonb_typeof(data) is distinct from 'object' or data = '{}'::jsonb
      or exists (select 1 from jsonb_object_keys(data) as k(field) where not (field = any(allowed))) then
      raise sqlstate '22023';
    end if;
    select string_agg(format('%I', field), ', '), string_agg(format('p.%I', field), ', '),
      string_agg(format('%1$I = p.%1$I', field), ', ')
      into columns, values_sql, assignments from jsonb_object_keys(data) as k(field);
  end if;
  if operation = 'create' then
    execute format('insert into public.%1$I(id,user_id,%2$s) select $2,$3,%3$s from pg_catalog.jsonb_populate_record(null::public.%1$I,$1) as p',
      relation, columns, values_sql) using data, target, owner_id;
  elsif operation = 'update' then
    execute format('update public.%1$I as item set %2$s from pg_catalog.jsonb_populate_record(null::public.%1$I,$1) as p where item.id=$2 and item.user_id=$3 and pg_catalog.to_jsonb(item)=$4 and (not $5 or pg_catalog.to_jsonb(item)->>''task_id'' is null)',
      relation, assignments) using data, target, owner_id, previous, entity = 'event';
  else
    execute format('delete from public.%I as item where item.id=$1 and item.user_id=$2 and pg_catalog.to_jsonb(item)=$3 and (not $4 or pg_catalog.to_jsonb(item)->>''task_id'' is null)',
      relation) using target, owner_id, previous, entity = 'event';
  end if;
  get diagnostics affected = row_count;
  if affected <> 1 then raise sqlstate '22023'; end if;
end;
$$;
revoke all on function adam_private.apply_core_action(uuid,jsonb) from public, anon, authenticated;

alter function public.adam_confirm_chat_change(uuid,boolean) set schema adam_private;
revoke all on function adam_private.adam_confirm_chat_change(uuid,boolean) from public, anon, authenticated;

create function public.adam_confirm_chat_change(proposal_id uuid, approve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  draft public.adam_chat_proposals%rowtype;
  action jsonb;
  outcome text := 'applied';
begin
  if owner_id is null or approve is null then
    raise exception 'Acceso institucional requerido.' using errcode = '42501';
  end if;
  select * into draft from public.adam_chat_proposals where id = proposal_id and user_id = owner_id for update;
  if not found then return 'missing'; end if;
  if draft.kind <> 'core.batch' then return adam_private.adam_confirm_chat_change(proposal_id, approve); end if;
  if draft.status <> 'pending' then return draft.status; end if;
  if not approve then
    outcome := 'declined';
  elsif draft.created_at < now() - interval '7 days' then
    outcome := 'stale';
  else
    begin
      if jsonb_typeof(draft.payload->'actions') is distinct from 'array'
        or jsonb_array_length(draft.payload->'actions') not between 1 and 8 then raise sqlstate '22023'; end if;
      for action in select value from jsonb_array_elements(draft.payload->'actions') loop
        perform adam_private.apply_core_action(owner_id, action);
      end loop;
    exception when data_exception or integrity_constraint_violation then
      -- The subtransaction rolls back the entire batch if any target changed.
      outcome := 'stale';
    end;
  end if;
  update public.adam_chat_proposals set status = outcome where id = draft.id and user_id = owner_id;
  return outcome;
end;
$$;
revoke all on function public.adam_confirm_chat_change(uuid,boolean) from public, anon, authenticated;
grant execute on function public.adam_confirm_chat_change(uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
