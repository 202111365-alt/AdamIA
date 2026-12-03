const permittedHeaders = 'authorization, x-client-info, apikey, content-type';

export function allowOrigin(request: Request, methods = 'POST, OPTIONS'): Record<string, string> | null {
  const origin = request.headers.get('origin');
  const configured = (Deno.env.get('ADAM_APP_ORIGIN') || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!origin || !configured.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': permittedHeaders,
    'Access-Control-Allow-Methods': methods,
    'Vary': 'Origin',
  };
}

export function json(body: object, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export function isUrp(email?: string) {
  return Boolean(email && /^[^@\s]+@urp\.edu\.pe$/iu.test(email));
}

export function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

export function supabaseServerKey() {
  const configured = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (configured) {
    try {
      const keys = JSON.parse(configured) as Record<string, string>;
      if (keys.default) return keys.default;
    } catch {
      // Some projects still inject only the legacy server key.
    }
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}
