begin;

-- Only PostgreSQL assigns the challenge ID. A spent QR cannot be registered again.
drop function public.adam_qr_start(uuid, text, text);

create function public.adam_qr_start(device_proof text, approval_code text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  challenge_id uuid := gen_random_uuid();
  expiration timestamptz;
begin
  if device_proof is null or approval_code is null
    or device_proof !~ '^[a-f0-9]{64}$' or approval_code !~ '^[0-9]{6}$'
    then raise exception 'Solicitud inválida.' using errcode = '22023'; end if;
  delete from adam_private.qr_requests where expires_at <= now();
  insert into adam_private.qr_requests(id, proof_hash, approval_hash)
    values (challenge_id, sha256(convert_to(device_proof, 'UTF8')), sha256(convert_to(approval_code, 'UTF8')))
    returning expires_at into expiration;
  return jsonb_build_object('challenge', challenge_id, 'expiresAt', expiration);
end;
$$;

revoke all on function public.adam_qr_start(text, text) from public, anon, authenticated;
grant execute on function public.adam_qr_start(text, text) to anon;

notify pgrst, 'reload schema';
commit;
