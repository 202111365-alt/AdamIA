import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, Shield, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { BrandMark, Card, ConfirmRemoval, Modal, Title } from './components';
import { formatDate } from './dates';
import { chatCapabilities, decideChatProposal, listChatProposals, requestChat, type ChatCapabilities, type ChatProposal } from './academic/chat';
import { attachmentProblem } from './academic/attachments';
import { ChatComposer } from './academic/chat-composer';
import { studentDataAnswer } from './academic/student-answers';
import { academicIntent, availabilityQuestion, isAvailabilityReply } from './academic/agent-request';
import { AgentExecutionDetails } from './academic/agent-execution-details';
import { addMessage, deleteThread, listMessages, listThreads } from './academic/conversations';
import { localAssistant } from './supabase';
import { useData } from './store';
import type { Message, Thread } from './types';

export default function Assistant() {
  const [params, setParams] = useSearchParams();
  const { data, refresh } = useData();
  const course = data.courses.find(item => item.id === params.get('curso'));
  const threadId = params.get('chat') || '';
  const [threads, setThreads] = useState<Thread[]>([]);
  const [histories, setHistories] = useState<Record<string, Message[]>>({});
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [saving, setSaving] = useState(false);
  const thread = threads.find(item => item.id === threadId);
  const history = histories[threadId] ?? [];
  const historyReady = !threadId || Boolean(histories[threadId]);
  const historyRequests = useRef(new Map<string, number>());
  const [message, setMessage] = useState(params.get('accion') === 'plan' ? 'Crea un plan de estudio' : course ? `Quiero revisar el curso «${course.name}». ` : '');
  const [status, setStatus] = useState('');
  const [generating, setGenerating] = useState(false);
  const [partialAnswer, setPartialAnswer] = useState('');
  const [removing, setRemoving] = useState(false);
  const [capabilities, setCapabilities] = useState<ChatCapabilities | null>();
  const [dataAnswers, setDataAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [retry, setRetry] = useState<{ messageId: string; files: File[] } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const dragDepth = useRef(0);
  const historyPanel = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  const activeThread = useRef<string | undefined>(undefined);
  const sending = useRef(false);
  const [proposals, setProposals] = useState<ChatProposal[]>([]);
  const [confirming, setConfirming] = useState<ChatProposal | null>(null);
  const [deciding, setDeciding] = useState(false);
  const configured = import.meta.env.VITE_ADAM_AI_ENABLED === 'true';
  const provider = capabilities?.available === true;
  const academicContextActive = capabilities?.academicContext === true && data.profile.chatAcademic;
  const planner = capabilities?.academicAgents === true && data.profile.chatAcademic;
  const checkingConnection = configured && capabilities === undefined;
  const busy = loadingThreads || saving || generating || deciding;
  const localHint = capabilities?.localStatus === 'credentials'
    ? 'Configura la clave de servidor de Supabase en .env.adam-chat.local y reinicia el backend.'
    : capabilities?.localStatus === 'model' ? 'Inicia el modelo local con el alias configurado para AdamIA.'
      : 'Inicia el backend local de AdamIA en el puerto 54323.';
  const connectionHint = localAssistant ? localHint
    : !configured ? 'Activa la IA generativa en la configuración del sitio.'
      : capabilities ? 'El servidor del asistente requiere un proveedor de IA habilitado.'
        : 'No se pudo conectar con el asistente. Vuelve a intentarlo cuando se restablezca la conexión.';
  const lastMessage = history.at(-1);
  const previousQuestionFor = (messageId?: string) => {
    const index = messageId ? history.findIndex(item => item.id === messageId) : -1;
    return (index < 0 ? history : history.slice(0, index)).filter(item => item.role === 'user').at(-1)?.content;
  };
  const lastAssistant = history.filter(item => item.role === 'assistant').at(-1);
  const canUsePlanner = (text: string) => planner && (academicIntent(text) !== null
    || (lastAssistant?.agentExecution?.status === 'needs_input'
      && lastAssistant.content.includes(availabilityQuestion) && isAvailabilityReply(text)));
  const attachmentMarker = '\n\nArchivos adjuntos:\n';
  const needsFiles = lastMessage?.content.includes(attachmentMarker) && retry?.messageId !== lastMessage.id;
  const recoveredAnswer = lastMessage?.role === 'user' && !lastMessage.content.includes(attachmentMarker)
    && !dataAnswers[lastMessage.id] && !canUsePlanner(lastMessage.content)
    ? studentDataAnswer(data, lastMessage.content, course?.id, undefined, previousQuestionFor(lastMessage.id)) : null;
  const canRetryLast = lastMessage?.role === 'user' && !dataAnswers[lastMessage.id] && !recoveredAnswer;
  const orderedThreads = [...threads].sort((a, b) =>
    (histories[b.id]?.at(-1)?.createdAt ?? b.lastActivityAt ?? b.createdAt)
      .localeCompare(histories[a.id]?.at(-1)?.createdAt ?? a.lastActivityAt ?? a.createdAt));

  const refreshHistory = useCallback(async (id: string) => {
    const request = (historyRequests.current.get(id) || 0) + 1;
    historyRequests.current.set(id, request);
    try {
      const messages = await listMessages(id);
      if (historyRequests.current.get(id) === request) setHistories(previous => ({ ...previous, [id]: messages }));
      return true;
    } catch { return false; }
  }, []);

  useEffect(() => {
    let active = true;
    void listThreads().then(items => { if (active) setThreads(items); })
      .catch(() => { if (active) setHistoryError('No se pudieron cargar las conversaciones.'); })
      .finally(() => { if (active) setLoadingThreads(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!threadId) return;
    let active = true;
    void refreshHistory(threadId).then(ok => {
      if (active && !ok) setStatus('No se pudo cargar esta conversación. Pulsa Recargar historial.');
    });
    return () => { active = false; };
  }, [threadId, refreshHistory]);

  async function reloadHistory() {
    try {
      const items = await listThreads();
      setThreads(items);
      setHistoryError('');
    } catch { setHistoryError('No se pudieron cargar las conversaciones.'); }
    if (threadId) setStatus(await refreshHistory(threadId) ? '' : 'No se pudo cargar esta conversación. Pulsa Recargar historial.');
  }

  function scrollToEnd() {
    const panel = historyPanel.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
    nearEnd.current = true;
    setAwayFromEnd(false);
  }

  useEffect(() => {
    const changedThread = activeThread.current !== thread?.id;
    activeThread.current = thread?.id;
    if (changedThread || nearEnd.current) scrollToEnd();
  }, [thread?.id, lastMessage?.id, proposals, partialAnswer, dataAnswers]);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    let latest = 0;
    const check = () => {
      const request = ++latest;
      void chatCapabilities().then(result => {
        if (active && request === latest) setCapabilities(result);
      }).catch(() => {
        if (active && request === latest) setCapabilities(null);
      });
    };
    check();
    window.addEventListener('focus', check);
    return () => {
      active = false;
      window.removeEventListener('focus', check);
    };
  }, [configured]);

  useEffect(() => {
    if (!configured || !thread?.id) return;
    let active = true;
    void listChatProposals(thread.id).then(result => { if (active) setProposals(result); }).catch(error => {
      if (active && error?.code !== 'PGRST205') setStatus('No se pudieron consultar las propuestas de esta conversación.');
    });
    return () => { active = false; };
  }, [configured, thread?.id, lastMessage?.id]);

  function chooseThread(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('chat', id);
    else next.delete('chat');
    setParams(next, { replace: true });
    setStatus('');
  }

  function switchThread(id: string) {
    setMessage('');
    setFiles([]);
    setRetry(null);
    chooseThread(id);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || checkingConnection || sending.current || (threadId && (!thread || !historyReady)) || (files.length && !provider)) return;
    const prompt = message.trim() || (files.length ? 'Analiza los archivos adjuntos.' : '');
    if (!prompt) return;
    if (files.length && prompt.length > 11100) { setStatus('Acorta el comentario a 11 100 caracteres para enviarlo con los archivos.'); return; }
    const question = files.length ? `${prompt}${attachmentMarker}${files.map(file => `• ${file.name}`).join('\n')}` : prompt;
    sending.current = true;
    setSaving(true);
    try {
      setStatus('');
      const saved = await addMessage(thread?.id || null, question);
      const createdAt = new Date().toISOString();
      historyRequests.current.set(saved.threadId, (historyRequests.current.get(saved.threadId) || 0) + 1);
      setHistories(previous => ({ ...previous, [saved.threadId]: [
        ...(previous[saved.threadId] || []), { id: saved.messageId, threadId: saved.threadId, role: 'user', content: question, createdAt },
      ] }));
      if (!thread) setThreads(previous => [{ id: saved.threadId, title: question.slice(0, 100), createdAt }, ...previous]);
      scrollToEnd();
      chooseThread(saved.threadId);
      setMessage('');
      setFiles([]);
      const answer = !files.length && !canUsePlanner(prompt)
        ? studentDataAnswer(data, prompt, course?.id, undefined, previousQuestionFor()) : null;
      if (answer) {
        setDataAnswers(current => ({ ...current, [saved.messageId]: answer }));
        setRetry(null);
        return;
      }
      setRetry({ messageId: saved.messageId, files });
      if (!provider && !canUsePlanner(prompt)) { setStatus(`Pregunta guardada. ${connectionHint}`); return; }
      await requestAnswer(saved.threadId, saved.messageId, files, prompt);
    } catch { setStatus('No se pudo guardar la pregunta. Inténtalo de nuevo.'); }
    finally { sending.current = false; setSaving(false); }
  }

  function addFiles(incoming: File[]) {
    if (!incoming.length || busy || sending.current) return;
    if (!provider || !capabilities) { setStatus('Inicia el asistente para adjuntar archivos.'); return; }
    const next = [...files];
    for (const file of incoming) {
      if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) next.push(file);
    }
    const problem = attachmentProblem(next, capabilities);
    if (problem) { setStatus(problem); return; }
    setFiles(next);
    setStatus('');
  }

  async function requestAnswer(conversationId: string, messageId: string, attachments: File[], question: string) {
    if (generating) return;
    const localAnswer = !attachments.length && !canUsePlanner(question)
      ? studentDataAnswer(data, question, course?.id, undefined, previousQuestionFor(messageId)) : null;
    if (localAnswer) {
      setDataAnswers(current => ({ ...current, [messageId]: localAnswer }));
      setRetry(null);
      setStatus('');
      return;
    }
    if (!provider && !canUsePlanner(question)) return;
    setGenerating(true);
    setPartialAnswer('');
    setStatus('Preparando respuesta…');
    try {
      const problem = await requestChat(messageId, course?.id, attachments, delta => setPartialAnswer(current => current + delta));
      if (problem) {
        if ([409, 429].includes(problem.status)) await refreshHistory(conversationId);
        setStatus(problem.message);
        return;
      }
      const loaded = await refreshHistory(conversationId);
      setRetry(null);
      setStatus(loaded ? '' : 'La respuesta se guardó. Recarga el historial para verla.');
    } catch {
      setStatus('Tu pregunta quedó guardada. El proveedor no pudo responder en este momento.');
    } finally {
      setPartialAnswer('');
      setGenerating(false);
    }
  }

  async function decide(proposal: ChatProposal, approve: boolean) {
    setDeciding(true);
    setStatus('');
    try {
      const outcome = await decideChatProposal(proposal.id, approve);
      setProposals(current => current.map(item => item.id === proposal.id ? { ...item, status: outcome } : item));
      setConfirming(null);
      if (outcome === 'applied' && !await refresh()) setStatus('Se aplicó el cambio. Recarga el espacio para ver los datos actualizados.');
    } catch {
      setStatus('No se pudo verificar el estado del cambio. Vuelve a intentarlo.');
      setConfirming(null);
    } finally { setDeciding(false); }
  }

  return <div className="flow assistant-page">
    <Title title="Asistente ADAM IA" sub="Prepara preguntas, ejercicios y planes de estudio."/>
    <div className={`assistant-drop${dragging ? ' is-dragging' : ''}`}
      onDragEnter={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current++;
        if (!busy) setDragging(true);
      }}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy || !provider ? 'none' : 'copy';
      }}
      onDragLeave={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(Array.from(event.dataTransfer.files));
      }}>
    <Card className="assistant">
      <div className="assistant-top"><span><span className="assistant-brand"><BrandMark/></span><strong>ADAM IA</strong></span>
        <div className="assistant-utilities"><span className="pill neutral"><i/> {provider ? 'IA habilitada' : 'Análisis de datos'}</span>
          <Link className="icon-button" aria-label="Privacidad del asistente" title="Privacidad del asistente" to="/configuracion#privacidad"><Shield size={17}/></Link></div></div>
      <div className="assistant-history-toolbar">
        <label className="inline-select" htmlFor="chat-history">Conversaciones
          <select id="chat-history" disabled={busy} value={thread?.id || ''} onChange={event => switchThread(event.target.value)}>
            <option value="">Nueva conversación</option>
            {orderedThreads.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        {threadId && <div className="actions"><button className="button secondary" disabled={busy} onClick={() => switchThread('')}>Nueva conversación</button>
          {thread && <button className="icon-button danger" disabled={busy} aria-label="Eliminar conversación" onClick={() => setRemoving(true)}><Trash2 size={16}/></button>}</div>}
      </div>
      {historyError && <p role="alert" className="notice">{historyError}</p>}
      {(historyError || /recarga(?:r)? (?:el )?historial/i.test(status)) && <button type="button" className="button secondary chat-reload" disabled={busy} onClick={() => void reloadHistory()}>Recargar historial</button>}
      {threadId && !thread && !loadingThreads && !historyError && <p role="status">La conversación solicitada no está disponible.</p>}
      {thread && !historyReady && !status && <p role="status">Cargando mensajes…</p>}
      {thread ? <div ref={historyPanel} className="assistant-history" role="region" tabIndex={0} aria-label="Mensajes de la conversación"
        onScroll={event => {
          const panel = event.currentTarget;
          nearEnd.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 85;
          setAwayFromEnd(!nearEnd.current);
        }}>
        {history.map(item => <Fragment key={item.id}>
          <article className={`conversation-message ${item.role}`}>
          <strong>{item.role === 'user' ? 'Tú' : 'ADAM IA'}</strong><p>{item.content}</p>
          {item.agentExecution && <AgentExecutionDetails execution={item.agentExecution}/>}
          {proposals.filter(proposal => proposal.message_id === item.id).map(proposal => <div className="assistant-proposal" key={proposal.id}>
            <ProposalDetails proposal={proposal}/>
            {proposal.status === 'pending' ? <div className="actions">
              <button className="button secondary" disabled={deciding || generating} onClick={() => setConfirming(proposal)}>Revisar y confirmar</button>
              <button className="button secondary" disabled={deciding || generating} onClick={() => void decide(proposal, false)}>Descartar</button>
            </div> : <p>{proposal.status === 'applied' ? 'Cambio aplicado.' : proposal.status === 'declined' ? 'Propuesta descartada.' : 'La propuesta caducó o el registro cambió.'}</p>}
          </div>)}
          </article>
          {(dataAnswers[item.id] || (item.id === lastMessage?.id && recoveredAnswer)) && <article className="conversation-message assistant">
            <strong>ADAM IA · Análisis de datos</strong><p>{dataAnswers[item.id] || recoveredAnswer}</p>
          </article>}
        </Fragment>)}
        {partialAnswer && history.at(-1)?.role === 'user' && <article className="conversation-message assistant" aria-busy="true">
          <strong>ADAM IA</strong><p>{partialAnswer}</p>
        </article>}
      </div> : <div className="assistant-content">
        <div className="assistant-welcome">
          <span className="hero-symbol"><Sparkles size={23}/></span>
          <h2>¿Qué quieres estudiar?</h2>
          <p>{course ? `Estás preparando una consulta sobre ${course.name}.` : 'Escribe tu pregunta para empezar.'}</p>
        </div>
      </div>}
      <div className="assistant-composer">
        {provider && academicContextActive && <p className="assistant-status">Contexto académico activado: AdamIA puede usar tus cursos, notas, tareas, exámenes y asistencia para responder preguntas abiertas.</p>}
        {provider && !academicContextActive && <p className="assistant-status">{data.profile.chatAcademic
          ? 'Tu permiso está guardado, pero el servicio todavía no habilita el uso de datos académicos privados.'
          : <>Para personalizar respuestas con tu situación, activa <Link to="/configuracion#privacidad">Usar mi contexto académico</Link>.</>}</p>}
        {thread && awayFromEnd && <button className="button secondary chat-latest" onClick={scrollToEnd}><ArrowDown size={15}/> Ir al final</button>}
        {status && !partialAnswer && <p role="status" className="notice"><ShieldAlert size={19}/> {status}</p>}
        {canRetryLast && (provider || canUsePlanner(lastMessage.content)) && !generating && (needsFiles
          ? <p className="assistant-status">Vuelve a adjuntar los archivos en un nuevo mensaje para retomar el análisis.</p>
          : <button className="button secondary" disabled={busy} onClick={() => void requestAnswer(threadId, lastMessage.id, retry?.messageId === lastMessage.id ? retry.files : [], lastMessage.content)}>Solicitar respuesta</button>)}
        {checkingConnection && <p role="status" className="assistant-status">Comprobando la conexión con el asistente…</p>}
        {!checkingConnection && !provider && !status && <p className="assistant-status">{localAssistant
          ? `Puedes consultar tus datos académicos. Para preguntas abiertas: ${localHint}`
          : 'Puedes consultar tus tareas, notas y exámenes. Las preguntas abiertas requieren IA generativa.'}</p>}
        <ChatComposer files={files} value={message} onChange={setMessage} onAdd={addFiles} onSubmit={submit}
          onRemove={index => { setFiles(current => current.filter((_, position) => position !== index)); setStatus(''); }}
          capabilities={capabilities ?? null} online={provider} busy={busy || checkingConnection || Boolean(threadId && (!thread || !historyReady))}/>
      </div>
    </Card>
    {dragging && <div className="assistant-drop-indicator" aria-hidden="true">Suelta los archivos para adjuntarlos</div>}
    </div>
    {confirming && <Modal title={confirming.kind === 'core.batch' ? 'Confirmar acciones' : 'Confirmar cambio académico'} onClose={() => setConfirming(null)}>
      <ProposalDetails proposal={confirming}/><p>Los cambios se guardarán en tu cuenta al confirmar.</p>
      <div className="actions modal-actions"><button className="button secondary" onClick={() => setConfirming(null)}>Cancelar</button>
        <button className="button" disabled={deciding} onClick={() => void decide(confirming, true)}>Aplicar cambio</button></div>
    </Modal>}
    {removing && thread && <ConfirmRemoval title="Eliminar conversación" pending={busy} onClose={() => setRemoving(false)} onRemove={async () => {
      if (saving) return;
      setSaving(true);
      try {
        await deleteThread(thread.id);
        setThreads(previous => previous.filter(item => item.id !== thread.id));
        switchThread('');
      } catch { setStatus('No se pudo eliminar la conversación. Inténtalo nuevamente.'); }
      finally { setRemoving(false); setSaving(false); }
    }}><p>Se eliminarán permanentemente todos los mensajes de «{thread.title}».</p></ConfirmRemoval>}
  </div>;
}

function ProposalDetails({ proposal }: { proposal: ChatProposal }) {
  if (proposal.kind === 'core.batch') return <div>{proposal.payload.actions.map((action, index) => <p key={index}>{action.summary}</p>)}</div>;
  const subject = `«${proposal.payload.title}»${proposal.payload.courseName ? ` en ${proposal.payload.courseName}` : ''}`;
  const text = proposal.kind === 'task.create'
    ? `Crear ${subject} para el ${formatDate(proposal.payload.due)}, prioridad ${proposal.payload.priority}.`
    : `Cambiar ${subject} de ${proposal.payload.expectedScore} a ${proposal.payload.score} sobre 20.`;
  return <p>{text}</p>;
}

