import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Check, Copy, MessageSquarePlus, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { courseKey, studentHref, summarizeCourses, type TeacherData } from './domain';
import { normalizeQuestion, teacherDataAnswer, teacherScope, type TeacherScope } from './insights';
import { askTeacherAI, teacherAICapabilities } from './assistant-api';

export type TeacherAssistantMessage = {
  id: string; role: 'user' | 'assistant'; text: string; mode: 'analysis' | 'model'; recordIds: string[]; context: string; scopeKey: string; scope?: TeacherScope; createdAt: string;
};
type Props = { data: TeacherData; root: string; demo: boolean; messages: TeacherAssistantMessage[]; setMessages: Dispatch<SetStateAction<TeacherAssistantMessage[]>> };
const directAnswers = new Set(['course-list', 'roster', 'highest-grade', 'lowest-grade', 'top-students']);

export default function TeacherAssistant({ data, root, demo, messages, setMessages }: Props) {
  const [draft, setDraft] = useState('');
  const [course, setCourse] = useState('');
  const [recordId, setRecordId] = useState('');
  const [mode, setMode] = useState<'auto' | 'analysis'>('auto');
  const [capabilities, setCapabilities] = useState<Awaited<ReturnType<typeof teacherAICapabilities>> | null>(null);
  const [checking, setChecking] = useState(!demo);
  const [connectionError, setConnectionError] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [share, setShare] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const presentation = capabilities?.presentation === true;
  const available = !demo && capabilities?.available === true && (capabilities.privateInput === true || presentation);
  const provider = capabilities?.provider === 'gemini' ? 'Gemini' : 'la IA';
  const courses = summarizeCourses(data);
  const students = data.records.filter(row => !course || courseKey(row.course) === course);
  const scope: TeacherScope = { ...(course && { course }), ...(recordId && { recordId }) };
  const context = [courses.find(row => row.key === course)?.name || 'Todos mis cursos', students.find(row => row.id === recordId)?.name].filter(Boolean).join(' · ');

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    setChecking(true);
    setConnectionError(false);
    void teacherAICapabilities(controller.signal).then(result => {
      if (!controller.signal.aborted) setCapabilities(result);
    }).catch(() => {
      if (!controller.signal.aborted) { setCapabilities(null); setConnectionError(true); }
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [demo, connectionAttempt]);
  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => {
    const panel = conversation.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [messages.length, pending]);

  async function send(question: string) {
    if (busy.current || !question.trim()) return;
    if (question.length > 2000) { setError('La consulta puede tener hasta 2000 caracteres.'); return; }
    let scoped: TeacherData;
    let activeScope = scope;
    let local;
    try {
      scoped = teacherScope(data, scope, question);
      const previous = messages.filter(turn => turn.role === 'assistant' && turn.mode === 'analysis').at(-1);
      if (!scope.course && !scope.recordId && scoped === data && previous?.scope
        && /^(?:y |entonces )|\b(?:ese curso|ese grupo|ayudarlos|apoyarlos)\b/.test(normalizeQuestion(question))) {
        activeScope = previous.scope;
        scoped = teacherScope(data, activeScope, question);
      }
      local = teacherDataAnswer(data, question, activeScope);
    } catch (reason) { setError((reason as Error).message); return; }
    const scopedCourses = summarizeCourses(scoped).map(item => item.key).sort();
    const resolvedScope = scopedCourses.length === 1 ? { ...activeScope, course: scopedCourses[0] } : activeScope;
    const scopeKey = JSON.stringify([resolvedScope.recordId ?? null, scopedCourses]);
    const useMode = mode === 'auto' && available && share && !directAnswers.has(local.intent)
      && (!presentation || local.intent === 'help') ? 'model' : 'analysis';
    if (useMode === 'analysis' && local.intent === 'help') {
      setError(mode === 'analysis' ? 'Selecciona Automático para hacer preguntas abiertas.'
        : checking ? 'Estamos comprobando la conexión. Vuelve a enviar la pregunta en unos segundos.'
        : available ? `Autoriza el envío a ${provider} para responder esta pregunta.`
        : demo ? 'Las preguntas abiertas están disponibles en el portal docente institucional.'
        : connectionError ? 'No se pudo conectar con el servicio docente. Comprueba la conexión y vuelve a intentarlo.'
        : 'Las preguntas abiertas requieren que el proveedor esté habilitado en el servidor docente.');
      return;
    }
    const replyContext = local.intent === 'course-list' ? 'Todos mis cursos'
      : presentation && useMode === 'model' ? 'Orientación docente' : scopedCourses.length === 1 ? scoped.records[0].course : context;
    busy.current = true; setPending(true); setError(''); setDraft(''); setCopyStatus('');
    const now = new Date().toISOString();
    const userMessage: TeacherAssistantMessage = { id: crypto.randomUUID(), role: 'user', text: question.trim(), mode: useMode, recordIds: [], context: replyContext, scopeKey, createdAt: now };
    setMessages(previous => [...previous, userMessage]);
    const controller = new AbortController(); request.current = controller;
    const appendReply = (text: string, recordIds: string[], replyMode: 'analysis' | 'model') => {
      if (controller.signal.aborted) return;
      const reply: TeacherAssistantMessage = { id: crypto.randomUUID(), role: 'assistant', text,
        mode: replyMode, recordIds, context: replyContext, scopeKey, scope: resolvedScope, createdAt: new Date().toISOString() };
      setMessages(previous => [...(replyMode === useMode ? previous : previous.map(turn => turn.id === userMessage.id ? { ...turn, mode: replyMode } : turn)), reply]);
    };
    try {
      if (useMode === 'analysis') {
        appendReply(local.text, local.recordIds, 'analysis');
      } else {
        // History from other scopes or non-generative analyses is not forwarded.
        const history = messages.filter(turn => turn.scopeKey === scopeKey && turn.mode === 'model').slice(-6).map(turn => ({ role: turn.role, content: turn.text }));
        const response = await askTeacherAI(question, presentation ? {} : resolvedScope, presentation ? [] : history, controller.signal);
        const references = (response.recordIds || []).filter(id => scoped.records.some(record => record.id === id));
        appendReply(response.answer, references, 'model');
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (useMode === 'model' && local.intent !== 'help' && local.intent !== 'clarify') {
        appendReply(local.text, local.recordIds, 'analysis');
        return;
      }
      setMessages(previous => previous.filter(turn => turn.id !== userMessage.id));
      setError(reason instanceof Error ? reason.message : 'No se pudo responder a la consulta.');
      setDraft(question);
    } finally { if (!controller.signal.aborted) { setPending(false); busy.current = false; } }
  }
  function submit(event: FormEvent) { event.preventDefault(); void send(draft); }
  async function copy(message: TeacherAssistantMessage) {
    try { await navigator.clipboard.writeText(message.text); setCopyStatus(message.id); }
    catch { setError('No se pudo copiar automáticamente. Puedes seleccionar el texto de la respuesta.'); }
  }
  return <div className="teacher-flow">
    <div className="teacher-heading"><div><h1>Asistente IA docente</h1><p>Consulta alertas y prepara acciones de seguimiento.</p></div>
      <button className="button secondary" disabled={pending || !messages.length} onClick={() => { setMessages([]); setDraft(''); setError(''); setCopyStatus(''); }}><MessageSquarePlus size={17}/> Nueva conversación</button></div>
    <section className="card teacher-ai">
      <header className="teacher-ai-header"><div><span className="teacher-ai-mark"><Sparkles size={22}/></span><div><strong>ADAM IA</strong><small>Apoyo al profesor</small></div></div><span className="teacher-ai-badge"><Activity size={14}/>{mode === 'auto' && available ? 'Modo automático' : 'Análisis de datos'}</span></header>
      <div className="teacher-ai-settings">
          <label>Contexto del curso<select aria-label="Curso del asistente" value={course} disabled={pending} onChange={event => { setCourse(event.target.value); setRecordId(''); setShare(false); }}><option value="">Todos mis cursos</option>{courses.map(row => <option value={row.key} key={row.key}>{row.name}</option>)}</select></label>
          <label>Estudiante (opcional)<select aria-label="Estudiante del asistente" value={recordId} disabled={pending} onChange={event => { setRecordId(event.target.value); setShare(false); }}><option value="">Todo el grupo</option>{students.map(row => <option value={row.id} key={row.id}>{row.name}{!course ? ` · ${row.course}` : ''}</option>)}</select></label>

        <label>Tipo de respuesta<select aria-label="Tipo de respuesta" value={mode} disabled={pending} onChange={event => { setMode(event.target.value as 'auto' | 'analysis'); setShare(false); setError(''); }}><option value="auto">Automático</option><option value="analysis">Solo datos del portal</option></select></label>
      </div>
      <div className="teacher-ai-mode-note"><ShieldCheck size={16}/><p>{mode === 'auto' && checking ? 'Comprobando la conexión con la IA…' : mode === 'analysis' || !available ? 'Consulta los datos del padrón dentro del portal.' : presentation ? 'Puedes consultar el padrón y hacer preguntas generales de docencia.' : 'Consulta tus cursos o autoriza el contexto para preparar clases, redactar mensajes y pedir explicaciones.'} {mode === 'auto' && connectionError && !checking && <button type="button" className="text-link" onClick={() => { setError(''); setConnectionAttempt(attempt => attempt + 1); }}>Comprobar conexión</button>}</p></div>
      {mode === 'auto' && available && <label className="teacher-ai-consent"><input type="checkbox" checked={share} disabled={pending} onChange={event => { setShare(event.target.checked); setError(''); }}/><span>{presentation ? `Permito enviar preguntas generales a ${provider}.` : `Permito compartir los nombres, notas, asistencia y comentarios de seguimiento del contexto seleccionado con ${provider}.`}</span></label>}
      {!messages.length ? <div className="teacher-ai-welcome"><span className="teacher-ai-orbit" aria-hidden="true"><Sparkles size={24}/></span><h2>Escribe tu consulta</h2></div>
        : <div ref={conversation} className="teacher-ai-conversation" aria-label="Conversación con el asistente docente">{messages.map(message => <article className={`teacher-ai-message ${message.role}`} key={message.id}>
          <header><strong>{message.role === 'user' ? 'Tú' : message.mode === 'model' ? 'ADAM IA · IA generativa' : 'ADAM IA · Análisis de datos'}</strong><span>{message.context}</span></header>
          <p>{message.text}</p>
          {message.role === 'assistant' && <footer><button onClick={() => void copy(message)} className="text-link">{copyStatus === message.id ? <Check size={14}/> : <Copy size={14}/>} {copyStatus === message.id ? 'Copiado' : 'Copiar respuesta'}</button>
            {message.recordIds.length > 0 && <div className="teacher-ai-references"><span>Fichas para revisar:</span>{message.recordIds.map(id => { const record = data.records.find(row => row.id === id); return record ? <Link key={id} to={studentHref(root, record)}>{record.name}<small>{record.course}</small></Link> : null; })}</div>}</footer>}
        </article>)}{pending && <p className="teacher-ai-pending" role="status">Preparando una respuesta con el contexto seleccionado…</p>}</div>}
      <div className="teacher-ai-composer">{error && <div className="notice" role="alert">{error}</div>}
        <p className="teacher-ai-context">Contexto actual: {context}</p>
        <form onSubmit={submit}><label className="sr-only" htmlFor="teacher-ai-question">Tu consulta al asistente docente</label><textarea ref={input} id="teacher-ai-question" value={draft} maxLength={2000} rows={3} disabled={pending} onChange={event => setDraft(event.target.value)} placeholder="Ej. ¿Qué estudiantes necesitan apoyo y qué puedo decirles?" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); } }}/><div><span>{draft.length}/2000 · Enter para enviar</span><button type="submit" className="button" disabled={pending || !draft.trim()} aria-label="Enviar consulta"><Send size={18}/></button></div></form>
        <p className="teacher-footnote">Conversación temporal: se conserva al navegar por el portal y se borra al recargar o cerrar sesión. Las propuestas no modifican datos ni envían mensajes.</p>
      </div>
    </section>
    <p className="sr-only" role="status">{copyStatus ? 'Respuesta copiada al portapapeles.' : ''}</p>
  </div>;
}
