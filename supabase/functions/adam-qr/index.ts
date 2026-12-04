import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { allowOrigin, isUrp, json, supabaseServerKey, validId } from '../_shared/http.ts';

Deno.serve(async request => {
  const cors = allowOrigin(request, 'GET, POST, OPTIONS');
  if (!cors) return json({ error: 'Origen no autorizado.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = supabaseServerKey();
  if (request.method === 'GET') return json({ available: Boolean(url && serviceKey) }, url && serviceKey ? 200 : 503, cors);
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);
  try {
    const { challenge, deviceProof } = await request.json();
    if (!validId(challenge) || typeof deviceProof !== 'string' || !/^[a-f0-9]{64}$/.test(deviceProof)) {
      return json({ error: 'Solicitud inválida.' }, 400, cors);
    }
    if (!url || !serviceKey) return json({ error: 'Servicio sin configurar.' }, 503, cors);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: owner, error } = await admin.rpc('adam_qr_redeem', { challenge, device_proof: deviceProof });
    if (error || !owner) return json({ error: 'La solicitud venció o ya se utilizó.' }, 409, cors);
    const { data: { user } } = await admin.auth.admin.getUserById(owner);
    if (!user?.email || !isUrp(user.email) || !user.email_confirmed_at || (user.banned_until && Date.parse(user.banned_until) > Date.now())) {
      return json({ error: 'Cuenta institucional no autorizada.' }, 403, cors);
    }
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email });
    if (link.error || link.data.user?.id !== owner || !link.data.properties?.hashed_token) {
      return json({ error: 'No se pudo finalizar el acceso.' }, 502, cors);
    }
    return json({ tokenHash: link.data.properties.hashed_token }, 200, cors);
  } catch {
    return json({ error: 'No se pudo finalizar el acceso.' }, 400, cors);
  }
});
