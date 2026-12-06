import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { json } from '../_shared/http.ts';
import { handleTeacherChat } from './handler.ts';

const project = new URL(Deno.env.get('VITE_SUPABASE_URL') || '');
if (project.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(project.host) || project.username || project.password || project.pathname !== '/' || project.search || project.hash) throw new Error('VITE_SUPABASE_URL debe ser el origen HTTPS del proyecto Supabase.');
const key = Deno.env.get('VITE_SUPABASE_PUBLISHABLE_KEY');
if (!key) throw new Error('Falta la clave pública del proyecto en .env.local.');
const allowed = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'];
const origins = Deno.env.get('ADAM_TEACHER_APP_ORIGIN') || allowed.join(',');
if (!origins.split(',').every(origin => allowed.includes(origin.trim()))) throw new Error('El servidor local solo acepta el frontend de desarrollo en 5173 o 5174.');
Deno.env.set('SUPABASE_URL', project.origin);
Deno.env.set('SUPABASE_ANON_KEY', key);
Deno.env.set('ADAM_APP_ORIGIN', origins);
Deno.env.set('ADAM_AI_ALLOW_LOCALHOST', 'true');
Deno.serve({ hostname: '127.0.0.1', port: 54324 }, request => new URL(request.url).pathname === '/functions/v1/adam-teacher-chat'
  ? handleTeacherChat(request, { env: name => Deno.env.get(name), makeClient: createClient }) : json({ error: 'Ruta no disponible.' }, 404));
