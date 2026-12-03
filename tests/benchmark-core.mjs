import { generate, resolveProvider } from '../supabase/functions/adam-chat/provider.ts';
import { hostedModels } from '../supabase/functions/adam-chat/routing.ts';

// MIT OCW: 18.06 (2010), examen final, problema 2; 6.006 (2020), tarea 2, problemas 2-1(c) y 2-3.
const question = "Responde en español, con una justificación breve por ejercicio (máximo 350 palabras). 1. Para los puntos (t,y)=(0,6),(1,4),(2,0), ajusta y=C+D·2^t por mínimos cuadrados. Da C y D y verifica el residuo. 2. Para n potencia de 2, resuelve T(n)=2T(n/2)+5n log2(n), con T(1)=Θ(1). Justifica la cota ajustada. 3. Hay una posición entera desconocida x entre 0 y n. Una consulta en i indica si x es menor, igual o mayor que i. Diseña un algoritmo que encuentre x en O(log(k+2)) consultas, k=min(x,n−x), y demuestra la cota.";
const env = name => process.env[name];
const remote = Boolean(env('ADAM_AI_ROUTE_PROVIDER') && env('ADAM_AI_ROUTE_PROVIDER') !== 'off');
let providers;
if (remote) {
  if (env('ADAM_BENCH_FREE_CONFIRMED') !== 'true') throw new Error('Verifica que la cuenta seleccionada permanezca en el plan gratuito.');
  const hosted = hostedModels(env);
  if (!hosted) throw new Error('El proveedor alojado no está configurado.');
  providers = [hosted.fast, hosted.deep];
} else {
  const local = resolveProvider(name => name === 'ADAM_AI_PROVIDER' ? 'compatible'
    : name === 'ADAM_AI_BASE_URL' ? 'http://127.0.0.1:11515/v1'
    : name === 'ADAM_AI_ALLOW_LOCALHOST' ? 'true'
    : name === 'ADAM_AI_MODEL' ? env(name) || 'qwen-1.5b' : env(name));
  providers = [local];
}

for (const provider of providers) {
  if (!provider) throw new Error('No hay un modelo configurado.');
  const start = performance.now();
  const response = await generate(provider, 'Responde en español con resultados comprobables.', [{ role: 'user', content: question }], undefined, 90_000);
  console.log(JSON.stringify({ model: provider.model, seconds: Math.round((performance.now() - start) / 100) / 10, response }));
}
