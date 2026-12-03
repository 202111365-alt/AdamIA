begin;

create table adam_private.qr_requests (
  id uuid primary key,
  proof_hash bytea not null,
  approval_hash bytea not null,
  approved_by uuid references auth.users(id) on delete cascade,
  attempts smallint not null default 0,
  expires_at timestamptz not null default now() + interval '3 minutes'
);
create index adam_qr_expirations on adam_private.qr_requests(expires_at);
alter table adam_private.qr_requests enable row level security;

create function public.adam_qr_start(challenge uuid, device_proof text, approval_code text)
returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare expiration timestamptz;
begin
  if challenge is null or device_proof is null or approval_code is null
    or device_proof !~ '^[a-f0-9]{64}$' or approval_code !~ '^[0-9]{6}$'
    then raise exception 'Solicitud inválida.' using errcode = '22023'; end if;
  delete from adam_private.qr_requests where expires_at <= now();
  insert into adam_private.qr_requests(id, proof_hash, approval_hash)
    values (challenge, sha256(convert_to(device_proof, 'UTF8')), sha256(convert_to(approval_code, 'UTF8')))
    returning expires_at into expiration;
  return expiration;
end;
$$;

create function public.adam_qr_status(challenge uuid, device_proof text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select case when attempts >= 5 then 'blocked'
    when approved_by is null then 'pending' else 'approved' end
    from adam_private.qr_requests where id = challenge and expires_at > now()
    and device_proof ~ '^[a-f0-9]{64}$' and proof_hash = sha256(convert_to(device_proof, 'UTF8'))), 'invalid');
$$;

create function public.adam_qr_approve(challenge uuid, approval_code text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  owner_id uuid := adam_private.urp_user_id();
  proposal adam_private.qr_requests%rowtype;
begin
  if owner_id is null or approval_code is null or approval_code !~ '^[0-9]{6}$' then return false; end if;
  select * into proposal from adam_private.qr_requests where id = challenge and expires_at > now() for update;
  if not found or proposal.attempts >= 5 or proposal.approved_by is not null then return false; end if;
  if proposal.approval_hash <> sha256(convert_to(approval_code, 'UTF8')) then
    update adam_private.qr_requests set attempts = attempts + 1 where id = challenge;
    return false;
  end if;
  update adam_private.qr_requests set approved_by = owner_id where id = challenge;
  return true;
end;
$$;

create function public.adam_qr_redeem(challenge uuid, device_proof text)
returns uuid
language sql security definer
set search_path = ''
as $$
  with claimed as (
    delete from adam_private.qr_requests
    where id = challenge and approved_by is not null and attempts < 5 and expires_at > now()
      and device_proof ~ '^[a-f0-9]{64}$' and proof_hash = sha256(convert_to(device_proof, 'UTF8'))
    returning approved_by
  ) select approved_by from claimed;
$$;

revoke all on function public.adam_qr_start(uuid, text, text) from public, anon, authenticated;
revoke all on function public.adam_qr_status(uuid, text) from public, anon, authenticated;
revoke all on function public.adam_qr_approve(uuid, text) from public, anon, authenticated;
revoke all on function public.adam_qr_redeem(uuid, text) from public, anon, authenticated;
grant execute on function public.adam_qr_start(uuid, text, text), public.adam_qr_status(uuid, text) to anon;
grant execute on function public.adam_qr_approve(uuid, text) to authenticated;
grant execute on function public.adam_qr_redeem(uuid, text) to service_role;

commit;
