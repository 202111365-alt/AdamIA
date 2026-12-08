import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { finiteAverage, gradeSummary, projectedGrade, replaceEvaluation } from '../../../src/academic/calculations.ts';
import { resourceTypes } from '../../../src/academic/resources.ts';
import { limaDate, read, summarizeOutcome } from './context.ts';
import { validId } from '../_shared/http.ts';

const tables = {
  course: { table: 'adam_courses', label: 'curso', key: 'name', fields: ['name','teacher','color','favorite','description','units','passing_grade'] },
  task: { table: 'adam_tasks', label: 'tarea', key: 'title', fields: ['title','due','priority','status','progress','course_id'] },
  event: { table: 'adam_events', label: 'evento', key: 'title', fields: ['title','date','time','type','course_id'] },
  grade: { table: 'adam_grades', label: 'nota', key: 'title', fields: ['title','score','weight','assessed_on','course_id'] },
  reminder: { table: 'adam_reminders', label: 'recordatorio', key: 'task_id', fields: ['task_id','remind_at','dismissed_at'] },
  resource: { table: 'adam_resources', label: 'recurso', key: 'title', fields: ['title','type','favorite','url','content','course_id'] },
  study: { table: 'adam_study_sessions', label: 'sesión', key: 'date', fields: ['date','minutes'] },
  memory: { table: 'adam_memories', label: 'recuerdo', key: 'title', fields: ['title','content'] },
} as const;

type Entity = keyof typeof tables;
type Operation = 'create' | 'update' | 'delete';
type Fields = Record<string, unknown>;
type Row = Fields & { id: string };
export type Intent = { entity: Entity; operation: Operation | 'list' | 'average' | 'simulate'; target?: string; course?: string; fields?: Fields };
type Action = { entity: Entity; operation: Operation; id: string; before: Row | null; data: Fields; summary: string };

const coreOperations = ['create','update','delete','list','average','simulate'] as const;
export const coreSchema = {
  type: 'object', required: ['actions'], additionalProperties: false,
  properties: {
    actions: { type: 'array', maxItems: 8, items: {
      type: 'object', required: ['entity','operation'], additionalProperties: false,
      properties: {
        entity: { enum: Object.keys(tables) }, operation: { enum: coreOperations },
        target: { type: 'string' }, course: { type: 'string' }, fields: { type: 'object', additionalProperties: true },
      },
    } },
    question: { type: 'string' },
  },
};

export const coreInstruction = `Convierte las instrucciones del estudiante en JSON {"actions":[{"entity":"...","operation":"...","target":"nombre existente","course":"nombre del curso","fields":{}}]}. En actions incluye cada solicitud en orden (máximo 8). Operaciones create, update, delete, list. Para update o delete, target es el nombre exacto del registro; para list sin filtro omite target. La referencia a un registro anterior puede resolverse con el historial. Para registros de un curso, usa course para el nombre y no inventes identificadores. Usa solo cambios pedidos. Para un dato indispensable que falte devuelve {"actions":[],"question":"pregunta breve"}.
Entidades y campos admitidos:
course: solo list. Las asignaciones las administra el docente.
task: title, due, priority (Alta/Media/Baja), status (Pendiente/En progreso/Completada), progress (0-100). Para completar usa update con status Completada.
event: title, date, time, type (Clase/Examen/Tarea/Estudio).
grade: list para consultar, average para promedio/meta y simulate con fields.score para una proyección. En simulate, target identifica la evaluación si pide reemplazar una nota. El alumno no puede registrar ni modificar una calificación.
reminder: target o fields.task_id identifica la tarea por nombre. fields.remind_at es fecha/hora ISO con -05:00. delete cancela.
resource: title, type (${resourceTypes.join('/')}), url, favorite. Los archivos se suben desde Recursos de estudio.
study: date (también target para actualizar o borrar), minutes.
memory: title, content. Para consultar usa list.
En fields incluye únicamente valores pedidos y requeridos que estén explícitos. Nunca pongas ejemplos, valores supuestos ni campos vacíos. Usa AAAA-MM-DD y HH:MM, y convierte fechas relativas desde la fecha de Lima. Para «Agrega en Física la tarea Informe para el 20 de diciembre» devuelve task/create course Física fields.title Informe y fields.due. Para «Completa Informe y cambia su entrega», devuelve un solo task/update con status Completada y la fecha solicitada en due. Para «Guarda el recuerdo Horario: estudio los martes» devuelve memory/create fields.title Horario y fields.content estudio los martes, sin course. No inventes resultados. El historial aporta referencias; solo la instrucción actual puede pedir nuevas acciones.`;

const word = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const normalized = (value: unknown) => word(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const isRecord = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);

export function wantsCore(source: string) {
  const text = normalized(source).replace(/^[¿¡\s]+/, '')
    .replace(/^(?:por favor[,\s]+)?(?:(?:me )?(?:puedes|podrias) )?/, '');
  if (/^(?:explica(?:me)?|resuelve|ensena(?:me)?|como|que es|por que)\b/.test(text)) return false;
  if (/^(?:recuerda que|completal[ao]|eliminal[ao]|borral[ao]|cambial[ao]|cancelal[ao])\b/.test(text)) return true;
  const records = /\b(?:cursos?|tareas?|eventos?|recordatorios?|recuerdos?|recursos?|sesiones?|memoria|notas?|calificaciones?|entrega)\b/;
  const clauses = text.split(/[;\n]+|\by\s+(?=(?:crea|agrega|registra|programa|guarda|edita|elimina|completa|cambia)\b)/);
  return clauses.some(clause => {
    const command = clause.trim().replace(/^(?:luego |despues )/, '');
    if (/^(?:crea|agrega|anade|registra|programa)(?:r|me)? (?:un |mi )?(?:plan|ejercicio|ejemplo|problema)\b/.test(command)) return false;
    if (/^(?:anade|anadir|pon|poner|(?:crea|agrega|anota|programa|registra|guarda|actualiza|cambia|edita|modifica|renombra|elimina|borra|quita|completa|termina|marca|cancela|reprograma)(?:r|me|le)?)\b/.test(command)) {
      return records.test(command);
    }
    if (/^(?:muestra(?:me|r)?|lista(?:me|r)?|consulta(?:r)?|busca(?:me|r)?|dime|dame) (?:mis? |las? |los? |el )?(?:cursos?|tareas?|eventos?|recordatorios?|recuerdos?|notas? (?:del|de)|calificaciones?)\b/.test(command)) return true;
    if (/^simula(?:r)? (?:mi |el |la )?(?:nota|promedio|calificacion)\b/.test(command)) return true;
    return /^(?:calcula|consulta|muestra|dime|dame) (?:mi |el )?promedio(?: actual)?(?: (?:del|de mi) curso\b|[.!?]*$)/.test(command);
  });
}

export function parseCorePlan(output: string): { actions: Intent[]; question: string } {
  try {
    const parsed: unknown = JSON.parse(output.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    if (!isRecord(parsed) || !Array.isArray(parsed.actions) || parsed.actions.length > 8) throw new Error();
    const actions = parsed.actions.map((item: unknown) => {
      if (!isRecord(item) || !Object.hasOwn(tables, word(item.entity))
        || !coreOperations.some(operation => operation === item.operation)) throw new Error();
      return { entity: word(item.entity), operation: word(item.operation), target: word(item.target),
        course: word(item.course), fields: isRecord(item.fields) ? item.fields : {} } as Intent;
    });
    return { actions, question: word(parsed.question).slice(0, 350) };
  } catch {
    return { actions: [], question: '' };
  }
}

const explicitlyMentioned: Record<string, RegExp> = {
  teacher: /\b(docente|profesor|profesora)\b/, description: /\bdescripcion\b/, units: /\bunidades?\b/,
  passing_grade: /\b(meta|nota minima)\b/, favorite: /\bfavorit[oa]\b/, color: /\bcolor\b/,
  progress: /\b(avance|progreso|por ciento)\b|%/, priority: /\b(prioridad|alta|media|baja)\b/,
  status: /\b(estado|completa|completada|termina|terminada|finaliza|pendiente|reabre|reabrir|en progreso)\b/,
  name: /\b(nombre|renombra|llame)\b/, title: /\b(nombre|titulo|renombra|llame)\b/,
};
const dateMentioned = /\d{4}-\d\d-\d\d|\d{1,2}[/-]\d{1,2}|\b(hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/;

const months = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const monthPattern = new RegExp(`\\b(\\d{1,2}) de (${months.join('|')})(?: (?:de|del) (20\\d\\d))?\\b`, 'g');

function explicitDate(text: string, today: string) {
  const dates = new Set<string>();
  const append = (year: string, month: string, day: string) => dates.add(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
  for (const [value] of text.matchAll(/\b20\d\d-\d\d-\d\d\b/g)) dates.add(value);
  for (const [, day, month, year] of text.matchAll(monthPattern)) append(year || today.slice(0, 4), String(months.indexOf(month) + 1), day);
  for (const [, day, month, year] of text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d\d))?\b/g)) append(year || today.slice(0, 4), month, day);
  const relative = text.match(/\b(pasado manana|manana|hoy)\b/g);
  for (const day of relative || []) {
    const offset = day === 'pasado manana' ? 2 : day === 'manana' ? 1 : 0;
    dates.add(new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10));
  }
  return dates.size === 1 ? [...dates][0] : undefined;
}

export function groundCorePlan(intents: Intent[], source: string, today = limaDate()): Intent[] {
  const plain = normalized(source);
  const clauses = plain.split(/[;\n]+|\by\s+(?=(?:crea|agrega|edita|elimina|completa|modifica|cambia|cancela|guarda|consulta)\b)/);
  const statedAverage = clauses.length === 1 && source.trim().match(/^(?:calcula|consulta|muestra|dime|dame)\s+(?:(?:mi|el)\s+)?promedio(?:\s+actual)?(?:\s+(?:del|de mi)\s+curso\s+([^;\n]+?))?[.!?]*$/i);
  if (statedAverage) return [{ entity: 'grade', operation: 'average', course: statedAverage[1]?.trim().replace(/^[«"“]|[»"”]$/g, '') }];
  let createdCourse = '';
  return intents.filter(intent => !['average','simulate'].includes(intent.operation) || intent.entity === 'grade' || /\b(promedio|simula|simulacion|nota minima)\b/.test(plain)).map(item => {
    const intent: Intent = ['average','simulate'].includes(item.operation) ? { ...item, entity: 'grade' } : item;
    const { entity, operation, target } = intent;
    let course = ['task','event','grade','resource','reminder'].includes(entity) ? intent.course : undefined;
    if (course && normalized(course) === normalized(target) && !plain.includes(`curso ${normalized(course)}`)) course = undefined;
    if (['list','average','simulate','delete'].includes(operation)) return { ...intent, course };
    const data = { ...intent.fields };
    if (!course && createdCourse && operation === 'create' && tables[entity].fields.some(key => key === 'course_id')
      && /\b(?:en|para) (?:ese|este|dicho|el mismo) curso\b/.test(plain)) course = createdCourse;
    if (operation === 'create' && ['course','task','event','grade','resource','memory'].includes(entity)) {
      const key = tables[entity].key;
      if (!data[key] && target && plain.includes(normalized(target))) data[key] = target;
    }
    for (const key of Object.keys(data)) {
      if (operation === 'create' && (required[entity] || []).includes(key)) continue;
      if (explicitlyMentioned[key] && !explicitlyMentioned[key].test(plain)) delete data[key];
    }
    if (!dateMentioned.test(plain)) {
      delete data.due;
      delete data.date;
      delete data.assessed_on;
      delete data.remind_at;
    }
    const related = target ? clauses.find(clause => clause.includes(normalized(target))) : undefined;
    const requestedDate = (related && explicitDate(related, today)) || explicitDate(plain, today);
    if (requestedDate) {
      if (entity === 'task' && (operation === 'create' || 'due' in data || /\b(fecha|entrega|vence)\b/.test(related || plain))) data.due = requestedDate;
      if (entity === 'event' || entity === 'study') data.date = requestedDate;
      if (entity === 'grade') data.assessed_on = requestedDate;
      if (entity === 'reminder' && /T\d\d:\d\d/.test(word(data.remind_at))) data.remind_at = `${requestedDate}${word(data.remind_at).slice(10)}`;
    }
    if (entity === 'task' && operation === 'update' && clauses.some(clause => {
      const completes = /\b(completa|termina|finaliza|marca (?:.+ )?como completada)\b/.test(clause);
      return completes && (intents.filter(item => item.entity === 'task' && item.operation === 'update').length === 1
        || (Boolean(target) && clause.includes(normalized(target))));
    })) data.status = 'Completada';
    if (entity === 'course' && operation === 'create') createdCourse = word(data.name);
    return { ...intent, course, fields: data };
  });
}

class CoreInput extends Error {}

function number(value: unknown, min: number, max: number, decimals = 0): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    && Math.abs(value * 10 ** decimals - Math.round(value * 10 ** decimals)) < 1e-7;
}

function date(value: unknown) {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const textRange = (value: unknown, max: number) => word(value).length > 0 && word(value).length <= max;
const rules: Record<string, (value: unknown) => boolean> = {
  name: value => textRange(value, 160), title: value => textRange(value, 200),
  teacher: value => typeof value === 'string' && value.length <= 160,
  description: value => typeof value === 'string' && value.length <= 4000,
  content: value => value === null || textRange(value, 1200),
  favorite: value => typeof value === 'boolean', color: value => /^#[\da-f]{6}$/i.test(word(value)),
  units: value => Array.isArray(value) && value.length <= 100 && value.every(unit => textRange(unit, 160)),
  course_id: value => value === null || validId(value), task_id: value => validId(value),
  due: date, date, assessed_on: date,
  time: value => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(word(value)),
  remind_at: value => /^20\d\d-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:-05:00|Z)$/.test(word(value)) && Number.isFinite(Date.parse(word(value))),
  status: value => ['Pendiente','En progreso','Completada'].includes(word(value)),
  priority: value => ['Alta','Media','Baja'].includes(word(value)),
  progress: value => number(value, 0, 100), minutes: value => number(value, 1, 1440),
  weight: value => number(value, .01, 100, 2), score: value => number(value, 0, 20, 2),
  passing_grade: value => value === null || number(value, 0, 20, 2),
  dismissed_at: value => value === null,
  url: value => value === null || (word(value).length <= 2048 && /^https?:\/\/[^\s]+$/i.test(word(value))),
};

const required: Partial<Record<Entity, string[]>> = {
  course: ['name'], task: ['title','due'], event: ['title','date','time','type'], grade: ['title','course_id','score','weight'],
  reminder: ['task_id','remind_at'], resource: ['title','type'], study: ['date','minutes'], memory: ['title','content'],
};

const names: Record<string,string> = {
  name: 'nombre', title: 'título', teacher: 'docente', description: 'descripción', units: 'unidades',
  passing_grade: 'meta', favorite: 'favorito', due: 'entrega', priority: 'prioridad', progress: 'avance', status: 'estado',
  date: 'fecha', time: 'hora', type: 'tipo', score: 'nota', weight: 'peso', assessed_on: 'fecha de evaluación',
  remind_at: 'aviso', url: 'enlace', content: 'contenido', minutes: 'minutos', color: 'color',
};

export async function prepareCore(db: SupabaseClient, owner: string, intents: Intent[], selectedCourse?: string) {
  const actions: Action[] = [];
  const results: string[] = [];
  const catalogs = new Map<Entity, Promise<Row[]>>();
  const rows = (entity: Entity) => {
    let catalog = catalogs.get(entity);
    if (!catalog) {
      catalog = read<Row[]>(db.from(tables[entity].table).select('*').eq('user_id', owner).order('id').limit(201));
      catalogs.set(entity, catalog);
    }
    return catalog;
  };
  const selectRow = async (entity: Entity, target: string, course?: string): Promise<Row> => {
    if (!target) throw new CoreInput(`Indica el nombre del ${tables[entity].label} que quieres seleccionar.`);
    let lookup = target;
    if (entity === 'reminder' && !validId(target)) lookup = (await selectRow('task', target, course)).id;
    const catalog = await rows(entity);
    const matches = catalog.filter(row => (!course || entity === 'reminder' || row.course_id === course) && (
      row.id === lookup || normalized(row[tables[entity].key]) === normalized(lookup)));
    if (matches.length > 1 || (catalog.length > 200 && !validId(lookup))) throw new CoreInput(`Hay varios registros posibles para «${target}». Especifica el curso o el identificador.`);
    if (!matches.length) throw new CoreInput(`No encontré ${tables[entity].label} «${target}» en tu cuenta.`);
    return matches[0];
  };
  const nameFor = async (entity: Entity, row: Row) => entity === 'reminder'
    ? word((await rows('task')).find(task => task.id === row.task_id)?.title) || 'tarea asociada'
    : word(row[tables[entity].key]);
  const describe = async (data: Fields) => {
    const course = data.course_id ? (await rows('course')).find(row => row.id === data.course_id)?.name : 'Sin curso';
    return Object.entries(data).filter(([key]) => key in names || key === 'course_id').map(([key, value]) => {
      const display = key === 'course_id' ? course : typeof value === 'boolean' ? value ? 'sí' : 'no' : value;
      return `${names[key] || 'curso'}: ${Array.isArray(display) ? display.join(', ') : display ?? '—'}`;
    }).join(' · ');
  };
  const newIds = new Set<string>();
  try {
    for (const intent of intents) {
      const { entity, operation, target, fields: input = {} } = intent;
      if ((entity === 'course' || entity === 'grade') && ['create', 'update', 'delete'].includes(operation)) {
        throw new CoreInput('Los docentes asignan los cursos y actualizan las calificaciones.');
      }
      const course = intent.course ? (await selectRow('course', intent.course)).id : undefined;

      if (operation === 'average' || operation === 'simulate') {
        if (entity !== 'grade') throw new CoreInput('Los promedios y las simulaciones se calculan sobre las notas.');
        const courseId = course || (operation === 'average' && target ? (await selectRow('course', target)).id : selectedCourse);
        if (operation === 'average') {
          const courses = (await rows('course')).filter(row => !newIds.has(row.id));
          if (!courseId && courses.length > 200) throw new CoreInput('Indica un curso para calcular su promedio.');
          const outcomes = await read<Parameters<typeof summarizeOutcome>[0][]>(db.rpc('adam_chat_outcomes', {
            course_ids: courseId ? [courseId] : courses.map(row => row.id),
          }));
          const summaries = outcomes.map(summarizeOutcome);
          const averages = summaries.map(row => row.promedioEvaluado);
          const overall = finiteAverage(averages);
          results.push(outcomes.length ? [!courseId && overall !== null ? `Promedio general de cursos calificados: ${overall.toFixed(2)}/20.` : '',
            ...summaries.slice(0, 20).map(row => `${row.curso}: ${row.promedioEvaluado === null ? 'sin notas' : `${row.promedioEvaluado}/20 evaluado`} (${row.pesoEvaluado} %). ${row.resumenMeta}`),
          ].filter(Boolean).join('\n') : 'No hay cursos registrados para calcular.');
          continue;
        }
        if (!number(input.score, 0, 20, 2)) throw new CoreInput('Indica la nota simulada de 0 a 20.');
        const replacement = target ? await selectRow('grade', target, courseId) : null;
        const scope = courseId || replacement?.course_id;
        if (!validId(scope)) throw new CoreInput('Indica el curso para la simulación.');
        const grades = await read<{id:string;score:number;weight:number}[]>(db.from('adam_grades').select('id,score,weight')
          .eq('user_id', owner).eq('course_id', scope).order('id').limit(1001));
        if (grades.length > 1000) throw new CoreInput('El curso supera el límite de 1000 notas por simulación.');
        const facts = grades.map(row => ({ ...row, score: Number(row.score), weight: Number(row.weight) }));
        const score = replacement ? gradeSummary(replaceEvaluation(facts, replacement.id, input.score), 0).average : projectedGrade(facts, input.score);
        results.push(score === null ? 'No hay notas para simular.' : `Simulación ${replacement ? 'del promedio evaluado' : 'de la nota final'}: ${score.toFixed(2)}/20.`);
        continue;
      }

      if (operation === 'list') {
        const scopedTasks = entity === 'reminder' && course ? new Set((await rows('task')).filter(row => row.course_id === course).map(row => row.id)) : null;
        const entries = (target ? [await selectRow(entity, target, course)] : await rows(entity))
          .filter(row => !newIds.has(row.id) && (!course || (scopedTasks ? scopedTasks.has(word(row.task_id))
            : entity === 'course' ? row.id === course : row.course_id === course)));
        const lines = await Promise.all(entries.slice(0, 15).map(async row => {
          const data = Object.fromEntries(tables[entity].fields.filter(key => key in row && key !== tables[entity].key).map(key => [key, row[key]]));
          if (typeof data.content === 'string') data.content = data.content.slice(0, entity === 'memory' ? 600 : 160);
          return `• ${await nameFor(entity, row)}${Object.keys(data).length ? ` · ${await describe(data)}` : ''}`;
        }));
        results.push(lines.length ? `${lines.join('\n')}${entries.length > 15 ? '\nMostrando los primeros 15. Acota la consulta para ver otros registros.' : ''}` : `No hay registros de ${tables[entity].label} en la consulta.`);
        continue;
      }

      const data = operation === 'delete' ? {} : { ...input };
      if (course && operation !== 'delete' && tables[entity].fields.some(key => key === 'course_id')) data.course_id = course;
      if (operation === 'create' && !('course_id' in data) && selectedCourse && tables[entity].fields.some(key => key === 'course_id')) data.course_id = selectedCourse;
      if (entity === 'reminder' && operation === 'create') {
        data.task_id = (await selectRow('task', word(data.task_id) || target || '', course)).id;
        delete data.course_id;
      }
      let row = operation === 'create' ? null : await selectRow(entity, target || '', course);
      if (entity === 'reminder' && operation === 'create') {
        row = (await rows('reminder')).find(item => item.task_id === data.task_id) || null;
        if (row) data.dismissed_at = null;
      }
      let verb: Operation = row && operation === 'create' ? 'update' : operation;
      if (entity === 'reminder' && operation === 'delete') { verb = 'update'; data.dismissed_at = new Date().toISOString(); }
      if (entity === 'reminder' && operation === 'update' && data.remind_at) data.dismissed_at = null;
      if (entity === 'event' && row?.task_id) throw new CoreInput('Ese evento proviene de una tarea. Cambia la tarea para actualizar el calendario.');
      if (entity === 'resource' && row?.attachment_path && (verb === 'delete' || 'type' in data || 'url' in data)) {
        throw new CoreInput('Abre Recursos de estudio para reemplazar o eliminar el archivo adjunto.');
      }
      if (entity === 'grade' && operation === 'create') data.assessed_on ??= limaDate();
      if (entity === 'task' && operation === 'create') { data.priority ??= 'Media'; data.progress ??= 0; }
      for (const [key, value] of Object.entries(data)) {
        if (key === 'course_id' && row?.course_id === value) { delete data.course_id; continue; }
        if (!tables[entity].fields.some(field => field === key)) throw new CoreInput(`El campo ${key} no se puede usar para ${tables[entity].label}.`);
        if (key === 'type') {
          const types: readonly string[] = entity === 'event' ? ['Clase','Examen','Tarea','Estudio'] : resourceTypes;
          if (!types.includes(word(value))) throw new CoreInput('Indica un tipo válido para el registro.');
        } else if (!(entity === 'reminder' && operation === 'delete' && key === 'dismissed_at')
          && !(entity === 'resource' && key === 'content' && textRange(value, 20000)) && !rules[key]?.(value)) {
          throw new CoreInput(`Revisa el valor de ${names[key] || key}.`);
        }
        if (typeof value === 'string') data[key] = value.trim();
      }
      if (verb === 'create' && (required[entity] || []).some(key => data[key] == null)) {
        throw new CoreInput(`Faltan datos para crear ${tables[entity].label}: ${(required[entity] || []).filter(key => data[key] == null).map(key => names[key] || (key === 'course_id' ? 'curso' : 'tarea')).join(', ')}.`);
      }
      if (data.course_id && !(await rows('course')).some(item => item.id === data.course_id)) throw new CoreInput('El curso indicado no pertenece a tu cuenta.');
      if (entity === 'task' && verb !== 'delete') {
        if (data.status === 'Completada') data.progress = 100;
        else if (data.status === 'Pendiente') data.progress = 0;
        else if (data.status === 'En progreso' && !data.progress) data.progress = number(row?.progress, 1, 99) ? row?.progress : 1;
        if (typeof data.progress === 'number') data.status = data.progress === 100 ? 'Completada' : data.progress === 0 ? 'Pendiente' : 'En progreso';
      }
      const after: Row = { ...(row || {}), ...data, id: row?.id || crypto.randomUUID() };
      if (entity === 'resource' && verb !== 'delete' && !after.attachment_path && !after.url && after.type !== 'Nota') {
        throw new CoreInput('Indica una URL HTTP(S) para el recurso.');
      }
      if (verb === 'update' && !Object.keys(data).length) throw new CoreInput('Indica qué datos quieres cambiar.');
      const existing = actions.find(action => action.id === after.id);
      if (existing && (existing.operation === 'delete' || verb === 'delete')) throw new CoreInput('Separa los cambios y la eliminación del mismo registro en consultas distintas.');
      const effectiveData = { ...existing?.data, ...data };
      const effectiveVerb = existing?.operation || verb;
      const label = await nameFor(entity, after);
      const verbLabel = entity === 'reminder' && operation === 'delete' ? 'Cancelar' : { create: 'Crear', update: 'Modificar', delete: 'Eliminar' }[effectiveVerb];
      const details = effectiveVerb === 'delete' || verbLabel === 'Cancelar' ? '' : await describe(effectiveData);
      const cascade = entity === 'course' && verb === 'delete' ? ' También se eliminarán los datos vinculados al curso.' : '';
      const summary = `${verbLabel} ${tables[entity].label} «${label}»${details ? ` · ${details}` : ''}.${cascade}`;
      const action = { entity, operation: effectiveVerb, id: after.id, before: existing ? existing.before : row ? { ...row } : null, data: effectiveData, summary };
      if (existing) Object.assign(existing, action);
      else actions.push(action);
      if (verb === 'create') { newIds.add(after.id); (await rows(entity)).push(after); }
      else if (row) Object.assign(row, after);
    }
  } catch (error) {
    if (error instanceof CoreInput) return { answer: error.message, proposal: null };
    throw error;
  }
  const answer = [...results, actions.length ? `Preparé ${actions.length} ${actions.length === 1 ? 'acción' : 'acciones'}. Confirma el lote para aplicarlo.` : ''].filter(Boolean).join('\n\n');
  return { answer: answer.slice(0, 12000), proposal: actions.length ? { kind: 'core.batch', actions } : null };
}
