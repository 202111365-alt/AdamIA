import type { AgentExecution, AgentId, AgentStatus, AgentStep } from '../../../src/academic/agent-execution.ts';
import type { AcademicAgentMode } from '../../../src/academic/agent-request.ts';
import { collectAcademicData, type AcademicDataPort } from './agent-data.ts';
import { addLocalDays, detectAcademicNeeds } from './agent-detector.ts';
import { availabilityInstructions, clockTime, findStudyBlocks, parseAvailability } from './agent-advisor.ts';
import { explainAcademicNeeds } from './agent-explainer.ts';
import { prepareStudyFollowup, type PrepareActions } from './agent-followup.ts';

type Request = { mode: AcademicAgentMode; question: string; courseId?: string };
type Dependencies = { data: AcademicDataPort; prepare: PrepareActions; now?: () => number };
type Result = { answer: string; proposal: Awaited<ReturnType<typeof prepareStudyFollowup>>['proposal']; trace: AgentExecution };
type Summary = Pick<AgentStep, 'output' | 'status' | 'recovery'>;

export async function coordinateAcademicAgents(request: Request, { data, prepare, now = () => performance.now() }: Dependencies): Promise<Result> {
  const started = now();
  const elapsed = (from: number) => Math.max(0, Math.round((now() - from) * 100) / 100);
  const steps: AgentStep[] = [];
  const id = crypto.randomUUID();
  const run = async <T>(agent: AgentId, operation: string, input: string,
    work: () => T | Promise<T>, summarize: (value: T) => Summary): Promise<T> => {
    const stepStart = now();
    try {
      const value = await work();
      steps.push({ agent, operation, input, durationMs: elapsed(stepStart), ...summarize(value) });
      return value;
    } catch (error) {
      steps.push({ agent, operation, input, durationMs: elapsed(stepStart), status: 'failed', output: 'Etapa interrumpida.',
        recovery: 'Revisa los datos o la conexión y realiza una nueva consulta.' });
      throw error;
    }
  };
  const done = (output: string): Summary => ({ output, status: 'completed' });
  const finish = (answer: string, status: AgentStatus = 'completed', proposal: Result['proposal'] = null): Result => {
    const durationMs = elapsed(started);
    return { answer, proposal, trace: { id, status, durationMs, model: null, tokens: 0, steps: [
      { agent: 'core', operation: 'Coordinar el análisis académico', input: request.mode === 'plan' ? 'Solicitud de planificación' : 'Solicitud de diagnóstico',
        output: `${steps.length} etapas ejecutadas. ${proposal ? 'Se preparó un lote para confirmar.' : 'Sin cambios preparados.'}`, status, durationMs }, ...steps,
    ] } };
  };

  try {
    const snapshot = await run('data', 'Consultar información autorizada', 'Contexto del estudiante autenticado',
      () => collectAcademicData(data, request), value => done(`${value.cursos.length} cursos, ${value.tareasPendientes.length} tareas y ${value.proximosExamenes.length} exámenes consultados.`));
    const needs = await run('detector', 'Cruzar rendimiento y fechas próximas', `${snapshot.cursos.length} cursos consultados`,
      () => detectAcademicNeeds(snapshot), value => done(`${value.difficult} cursos en riesgo y ${value.ungraded} sin notas.`));
    const explanation = await run('explainer', 'Explicar el diagnóstico', `${needs.courses.length} diagnósticos de curso`,
      () => explainAcademicNeeds(snapshot, needs), () => done('Resumen de notas, metas y fechas registradas.'));
    if (request.mode === 'diagnosis' || !needs.courses.length) return finish(explanation);

    const guidance = await run('advisor', 'Organizar bloques dentro de la disponibilidad', 'Rangos expresados por el estudiante y calendario autorizado', async () => {
      const windows = parseAvailability(request.question, snapshot.fechaLocal);
      if (!windows.length) return { reason: 'availability', blocks: [] } as const;
      const calendar = await data.calendar(addLocalDays(snapshot.fechaLocal, 1), addLocalDays(snapshot.fechaLocal, 7));
      if (calendar.length > 500) return { reason: 'capacity', blocks: [] } as const;
      return { reason: 'slots', blocks: findStudyBlocks(needs, windows, calendar) } as const;
    }, value => value.blocks.length ? done(`${value.blocks.length} bloques encontrados sin cruces con el calendario consultado.`)
      : { status: 'needs_input', output: 'No se reservaron bloques.', recovery: value.reason === 'capacity'
        ? 'El calendario supera el límite de esta consulta.' : 'Solicitar rangos válidos o diferentes al estudiante.' });
    if (!guidance.blocks.length) {
      const prompt = guidance.reason === 'capacity' ? 'Tu calendario supera el límite de 500 eventos en siete días. No pude verificar un horario con seguridad.'
        : guidance.reason === 'slots' ? 'Tus rangos se cruzan con el calendario o dejan menos de 25 minutos libres. ' + availabilityInstructions
          : availabilityInstructions;
      return finish(`${explanation}\n\n${prompt}`, 'needs_input');
    }

    const prepared = await run('followup', 'Preparar tareas y eventos para confirmar', `${guidance.blocks.length} bloques calculados`,
      () => prepareStudyFollowup([...guidance.blocks], prepare), value => value.proposal ? done(`${value.proposal.actions.length} acciones pendientes de confirmación.`)
        : { status: 'failed', output: 'Core rechazó el lote.', recovery: 'Pide un plan nuevo para volver a comprobar los datos.' });
    if (!prepared.proposal) return finish(`${explanation}\n\n${prepared.answer || 'El plan no pudo prepararse. Vuelve a solicitarlo.'}`, 'failed');
    const agenda = guidance.blocks.map(block => `• ${block.date} · ${clockTime(block.start)}–${clockTime(block.end)} · ${block.courseName}`);
    return finish([explanation, '', 'Tu plan de estudio (hora de Lima)', ...agenda,
      'Para evitar cruces, reservo una hora desde el inicio de cada evento registrado. Revisa y confirma para agregar los bloques al calendario y las tareas de repaso.'].join('\n'), 'completed', prepared.proposal);
  } catch {
    return finish('No pude completar el análisis académico. Revisa la conexión o prueba con una nueva consulta.', 'failed');
  }
}
