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
  return {
    plugins: [react()],
    server: env.VITE_ADAM_AI_ENABLED === 'true' && env.VITE_ADAM_AI_LOCAL !== 'true' && env.VITE_SUPABASE_URL ? {
      proxy: {
        '/__adam-ai-chat': {
          target: env.VITE_SUPABASE_URL,
          changeOrigin: true,
          rewrite: () => '/functions/v1/adam-chat',
          configure: proxy => {
            const approvedOrigin = env.VITE_ADAM_PUBLIC_ORIGIN || 'https://adamia.vercel.app';
            proxy.on('proxyReq', proxyReq => proxyReq.setHeader('origin', approvedOrigin));
          },
        },
      },
    } : undefined,
    build: {
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/, includeDependenciesRecursively: false },
        { name: 'three-renderer', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/, includeDependenciesRecursively: false },
      ] } } },
    },
  };
});
