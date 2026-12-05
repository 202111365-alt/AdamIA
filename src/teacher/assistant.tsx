import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { Activity, BookOpen, Check, Copy, FilePenLine, ListChecks, MessageSquarePlus, Send, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { courseKey, studentHref, summarizeCourses, type TeacherData } from './domain';
import { teacherDataAnswer, teacherScope, type TeacherScope } from './insights';
import { askTeacherAI, teacherAICapabilities } from './assistant-api';

export type TeacherAssistantMessage = {
  id: string; role: 'user' | 'assistant'; text: string; mode: 'analysis' | 'model'; recordIds: string[]; context: string; scopeKey: string; createdAt: string;
};
type Props = { data: TeacherData; root: string; demo: boolean; messages: TeacherAssistantMessage[]; setMessages: Dispatch<SetStateAction<TeacherAssistantMessage[]>> };
const prompts = [
  { title: 'Priorizar estudiantes', text: '¿Qué estudiantes necesitan atención primero y por qué?', icon: Users },
  { title: 'Comparar mis cursos', text: '¿Qué cursos necesitan más apoyo y qué debería reforzar?', icon: BookOpen },
  { title: 'Preparar un mensaje', text: 'Redacta un mensaje de apoyo para el estudiante seleccionado.', icon: FilePenLine },
  { title: 'Revisar seguimientos', text: '¿Qué seguimientos y revisiones tengo pendientes?', icon: ListChecks },
];

export default function TeacherAssistant({ data, root, demo, messages, setMessages }: Props) {
  const [draft, setDraft] = useState('');
  const [course, setCourse] = useState('');
  const [recordId, setRecordId] = useState('');
  const [mode, setMode] = useState<'analysis' | 'model'>('analysis');
  const [available, setAvailable] = useState(false);
  const [checking, setChecking] = useState(!demo);
  const [share, setShare] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const courses = summarizeCourses(data);
  const students = data.records.filter(row => !course || courseKey(row.course) === course);
  const scope: TeacherScope = { ...(course && { course }), ...(recordId && { recordId }) };
  const context = [courses.find(row => row.key === course)?.name || 'Todos mis cursos', students.find(row => row.id === recordId)?.name].filter(Boolean).join(' · ');

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    void teacherAICapabilities(controller.signal).then(result => {
      if (!controller.signal.aborted) { setAvailable(result?.available === true && result.privateInput === true); setChecking(false); }
    });
    return () => controller.abort();
  }, [demo]);
  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => { if (messages.length) end.current?.scrollIntoView({ behavior: 'instant', block: 'nearest' }); }, [messages.length, pending]);

  async function send(question: string, useMode = mode) {
    if (busy.current || !question.trim()) return;
    if (question.length > 2000) { setError('La consulta puede tener hasta 2000 caracteres.'); return; }
    if (useMode === 'model' && (!available || !share)) { setError('Activa el permiso de contexto docente para consultar a la IA.'); return; }
    let scoped: TeacherData;
    try { scoped = teacherScope(data, scope, question); } catch (reason) { setError((reason as Error).message); return; }
    const scopedCourses = summarizeCourses(scoped).map(item => item.key).sort();
    const scopeKey = JSON.stringify([scope.recordId ?? null, scopedCourses]);
    const replyContext = !scope.course && !scope.recordId && scopedCourses.length === 1
      ? scoped.records[0].course : context;
    busy.current = true; setPending(true); setError(''); setDraft(''); setCopyStatus('');
    const now = new Date().toISOString();
    const userMessage: TeacherAssistantMessage = { id: crypto.randomUUID(), role: 'user', text: question.trim(), mode: useMode, recordIds: [], context: replyContext, scopeKey, createdAt: now };
    setMessages(previous => [...previous, userMessage]);
    const controller = new AbortController(); request.current = controller;
    const appendReply = (text: string, recordIds: string[], replyMode: 'analysis' | 'model') => {
      if (controller.signal.aborted) return;
      setMessages(previous => [...previous, { id: crypto.randomUUID(), role: 'assistant', text,
        mode: replyMode, recordIds, context: replyContext, scopeKey, createdAt: new Date().toISOString() }]);
    };
    try {
      if (useMode === 'analysis') {
        const response = teacherDataAnswer(data, question, scope);
        appendReply(response.text, response.recordIds, 'analysis');
      } else {
        // History from other scopes or non-generative analyses is not forwarded.
        const history = messages.filter(turn => turn.scopeKey === scopeKey && turn.mode === 'model').slice(-6).map(turn => ({ role: turn.role, content: turn.text }));
        const response = await askTeacherAI(question, scope, history, controller.signal);
        const references = (response.recordIds || []).filter(id => scoped.records.some(record => record.id === id));
        appendReply(response.answer, references, 'model');
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (useMode === 'model') {
        const fallback = teacherDataAnswer(data, question, scope);
        if (fallback.intent !== 'help') {
          appendReply(fallback.text, fallback.recordIds, 'analysis');
          setError('La IA generativa no respondió. Mostramos el análisis del padrón con los datos actuales.');
          return;
        }
      }
      setError(reason instanceof Error ? reason.message : 'No se pudo responder a la consulta.');
      setDraft(question);
    } finally { if (!controller.signal.aborted) { setPending(false); busy.current = false; } }
  }
  function submit(event: FormEvent) { event.preventDefault(); void send(draft); }
  function choosePrompt(text: string) { setDraft(text); input.current?.focus(); }
  async function copy(message: TeacherAssistantMessage) {
    try { await navigator.clipboard.writeText(message.text); setCopyStatus(message.id); }
    catch { setError('No se pudo copiar automáticamente. Puedes seleccionar el texto de la respuesta.'); }
  }
  return <div className="teacher-flow">
    <div className="teacher-heading"><div><p className="teacher-eyebrow">UNA SEGUNDA MIRADA PARA ACOMPAÑAR MEJOR</p><h1>Asistente IA docente</h1><p>Convierte las señales académicas en decisiones de apoyo y conversaciones más cercanas.</p></div>
      <button className="button secondary" disabled={pending || !messages.length} onClick={() => { setMessages([]); setDraft(''); setError(''); setCopyStatus(''); }}><MessageSquarePlus size={17}/> Nueva conversación</button></div>
    <section className="card teacher-ai">
      <header className="teacher-ai-header"><div><span className="teacher-ai-mark"><Sparkles size={22}/></span><div><strong>ADAM IA</strong><small>Apoyo al profesor</small></div></div><span className="teacher-ai-badge"><Activity size={14}/>{mode === 'model' ? 'IA generativa' : 'Análisis de datos · sin modelo'}</span></header>
      <div className="teacher-ai-settings">
        <label>Contexto del curso<select aria-label="Curso del asistente" value={course} disabled={pending} onChange={event => { setCourse(event.target.value); setRecordId(''); setShare(false); }}><option value="">Todos mis cursos</option>{courses.map(row => <option value={row.key} key={row.key}>{row.name}</option>)}</select></label>
        <label>Estudiante (opcional)<select aria-label="Estudiante del asistente" value={recordId} disabled={pending} onChange={event => { setRecordId(event.target.value); setShare(false); }}><option value="">Todo el grupo</option>{students.map(row => <option value={row.id} key={row.id}>{row.name}{!course ? ` · ${row.course}` : ''}</option>)}</select></label>
        <label>Tipo de respuesta<select aria-label="Tipo de respuesta" value={mode} disabled={pending} onChange={event => { setMode(event.target.value as 'analysis' | 'model'); setShare(false); setError(''); }}><option value="analysis">Análisis de datos</option><option value="model" disabled={!available}>IA generativa{available ? '' : ' · no disponible'}</option></select></label>
      </div>
      <div className="teacher-ai-mode-note"><ShieldCheck size={16}/><p>{mode === 'analysis' ? 'Consulta por reglas los datos registrados. No usa un modelo de IA ni envía información a un proveedor.' : 'La IA consulta el padrón autorizado. Sus respuestas son propuestas para revisar antes de actuar.'} {demo ? 'Estás usando estudiantes ficticios.' : checking ? 'Comprobando disponibilidad de IA generativa…' : !available ? 'La IA generativa docente aún no está conectada.' : ''}</p></div>
      {mode === 'model' && <label className="teacher-ai-consent"><input type="checkbox" checked={share} disabled={pending} onChange={event => setShare(event.target.checked)}/><span>Permito usar los nombres, notas, asistencia y comentarios de seguimiento del contexto seleccionado con el proveedor de IA configurado. No se consultan los chats ni recuerdos privados del estudiante.</span></label>}
      {!messages.length ? <div className="teacher-ai-welcome"><span className="teacher-ai-orbit" aria-hidden="true"><Sparkles size={31}/></span><h2>¿A quién podemos apoyar hoy?</h2><p>Una pregunta puede ser el inicio de una mejor intervención.</p><div className="teacher-ai-prompts">{prompts.map(({ title, text, icon: Icon }) => <button key={title} onClick={() => choosePrompt(text)}><Icon size={20}/><span>{title}</span></button>)}</div></div>
        : <div className="teacher-ai-conversation" aria-label="Conversación con el asistente docente">{messages.map(message => <article className={`teacher-ai-message ${message.role}`} key={message.id}>
          <header><strong>{message.role === 'user' ? 'Tú' : message.mode === 'model' ? 'ADAM IA · IA generativa' : 'ADAM IA · Análisis de datos'}</strong><span>{message.context}</span></header>
          <p>{message.text}</p>
          {message.role === 'assistant' && <footer><button onClick={() => void copy(message)} className="text-link">{copyStatus === message.id ? <Check size={14}/> : <Copy size={14}/>} {copyStatus === message.id ? 'Copiado' : 'Copiar respuesta'}</button>
            {message.recordIds.length > 0 && <div className="teacher-ai-references"><span>Fichas para revisar:</span>{message.recordIds.map(id => { const record = data.records.find(row => row.id === id); return record ? <Link key={id} to={studentHref(root, record)}>{record.name}<small>{record.course}</small></Link> : null; })}</div>}</footer>}
        </article>)}{pending && <p className="teacher-ai-pending" role="status">Preparando una respuesta con el contexto seleccionado…</p>}<div ref={end}/></div>}
      <div className="teacher-ai-composer">{error && <div className="notice" role="alert">{error}{mode === 'model' && <button className="text-link" onClick={() => { setMode('analysis'); setError(''); }}>Usar análisis de datos</button>}</div>}
        <p className="teacher-ai-context">Contexto actual: {context}</p>
        <form onSubmit={submit}><label className="sr-only" htmlFor="teacher-ai-question">Tu consulta al asistente docente</label><textarea ref={input} id="teacher-ai-question" value={draft} maxLength={2000} rows={3} disabled={pending} onChange={event => setDraft(event.target.value)} placeholder="Ej. ¿Qué estudiantes necesitan apoyo y qué puedo decirles?" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); } }}/><div><span>{draft.length}/2000 · Enter para enviar</span><button type="submit" className="button" disabled={pending || !draft.trim() || (mode === 'model' && !share)} aria-label="Enviar consulta"><Send size={18}/></button></div></form>
        <p className="teacher-footnote">Conversación temporal: se conserva al navegar por el portal y se borra al recargar o cerrar sesión. Las propuestas no modifican datos ni envían mensajes.</p>
      </div>
    </section>
    <p className="sr-only" role="status">{copyStatus ? 'Respuesta copiada al portapapeles.' : ''}</p>
  </div>;
}
