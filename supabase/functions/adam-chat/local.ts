import { json } from '../_shared/http.ts';
import { handleAdamChat } from './handler.ts';

const host = '127.0.0.1';
const port = 54323;
const appOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173'];
const readEnv = (name: string) => Deno.env.get(name);

const projectUrl = new URL(readEnv('VITE_SUPABASE_URL') || 'https://ifsckqkuejbgtrjscugh.supabase.co');
if (projectUrl.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(projectUrl.host)
  || projectUrl.username || projectUrl.password || projectUrl.search || projectUrl.hash || projectUrl.pathname !== '/') {
  throw new Error('VITE_SUPABASE_URL debe ser el origen HTTPS del proyecto de Supabase.');
}

function modelEndpoint(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== host || url.pathname !== '/v1'
    || url.username || url.password || url.search || url.hash) {
    throw new Error('Los modelos deben ejecutarse en esta computadora en http://127.0.0.1:<puerto>/v1.');
  }
  return url.href;
}

const modelUrl = modelEndpoint(readEnv('ADAM_AI_BASE_URL') || 'http://127.0.0.1:11515/v1');
const visionUrl = readEnv('ADAM_AI_VISION_BASE_URL');
if (visionUrl) {
  if (!readEnv('ADAM_AI_VISION_MODEL')) throw new Error('Falta ADAM_AI_VISION_MODEL para el servidor de visión.');
  Deno.env.set('ADAM_AI_VISION_BASE_URL', modelEndpoint(visionUrl));
}

const publishableKey = readEnv('VITE_SUPABASE_PUBLISHABLE_KEY');
if (!publishableKey) throw new Error('Falta VITE_SUPABASE_PUBLISHABLE_KEY en .env.local.');
const origin = readEnv('ADAM_APP_ORIGIN') || appOrigins.join(',');
if (!origin.split(',').every(value => appOrigins.includes(value.trim()))) {
  throw new Error('El asistente local solo acepta el frontend de desarrollo de AdamIA en el puerto 5173.');
}

Deno.env.set('SUPABASE_URL', projectUrl.origin);
Deno.env.set('SUPABASE_ANON_KEY', publishableKey);
Deno.env.set('ADAM_AI_PROVIDER', 'compatible');
Deno.env.set('ADAM_AI_ALLOW_LOCALHOST', 'true');
Deno.env.set('ADAM_AI_BASE_URL', modelUrl);
Deno.env.set('ADAM_AI_MODEL', readEnv('ADAM_AI_MODEL') || 'gemma-4-e2b');
Deno.env.set('ADAM_APP_ORIGIN', origin);

if (!readEnv('SUPABASE_SECRET_KEY') && !readEnv('SUPABASE_SERVICE_ROLE_KEY')) {
  console.warn('Falta la clave de servidor de Supabase en .env.adam-chat.local. El historial seguirá disponible.');
}

Deno.serve({ hostname: host, port }, request => new URL(request.url).pathname === '/functions/v1/adam-chat'
  ? handleAdamChat(request, true)
  : json({ error: 'Ruta no disponible.' }, 404));
