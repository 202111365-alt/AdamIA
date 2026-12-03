import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { isPublicSupabaseKey } from './src/auth/domain.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !isPublicSupabaseKey(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY debe ser una clave publicable o anon. No se generó el bundle.');
  }
  if (Object.keys(env).some(name => /^VITE_.*(?:SERVICE_ROLE|SECRET|AI_API_KEY|OPENAI_API_KEY)/i.test(name))) {
    throw new Error('Quita las variables privadas con prefijo VITE_ antes de compilar.');
  }
  return { plugins: [react()] };
});
