import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { isPublicSupabaseKey } from './src/auth/domain.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !isPublicSupabaseKey(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY debe ser una clave publicable o anon. No se generó el bundle.');
  }
  if (Object.keys(env).some(name => /^VITE_.*(?:SERVICE_ROLE|SECRET|API_KEY|PRIVATE_KEY|PASSWORD|TOKEN)/i.test(name))) {
    throw new Error('Quita las variables privadas con prefijo VITE_ antes de compilar.');
  }
  if (process.env.VERCEL === '1' && env.VITE_SUPABASE_URL) {
    const url = new URL(env.VITE_SUPABASE_URL);
    if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
      throw new Error('VITE_SUPABASE_URL debe ser el origen HTTPS del proyecto publicado.');
    }
  }
  const proxies: Record<string, { target: string; changeOrigin: boolean; headers: Record<string, string>; rewrite: (path: string) => string }> = {};
  if (env.VITE_SUPABASE_URL && env.VITE_ADAM_AI_ENABLED === 'true' && env.VITE_ADAM_AI_LOCAL !== 'true') {
    proxies['/__adam_chat'] = {
      target: env.VITE_SUPABASE_URL, changeOrigin: true, headers: { Origin: 'https://adamia.vercel.app' },
      rewrite: path => path.replace(/^\/__adam_chat$/, '/functions/v1/adam-chat'),
    };
  }
  if (env.VITE_SUPABASE_URL && env.VITE_ADAM_TEACHER_AI_LOCAL !== 'true') {
    proxies['/__adam_teacher_chat'] = {
      target: env.VITE_SUPABASE_URL, changeOrigin: true, headers: { Origin: 'https://adamia.vercel.app' },
      rewrite: path => path.replace(/^\/__adam_teacher_chat$/, '/functions/v1/adam-teacher-chat'),
    };
  }
  return {
    plugins: [react()],
    server: Object.keys(proxies).length ? { proxy: proxies } : undefined,
    build: {
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/, includeDependenciesRecursively: false },
        { name: 'three-renderer', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/, includeDependenciesRecursively: false },
      ] } } },
    },
  };
});
