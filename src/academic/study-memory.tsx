import { useEffect, useState } from 'react';
import { loadStudyMemory, saveStudyMemory } from './chat';

export function StudyMemoryEditor({ userId, onAvailable }: { userId: string; onAvailable: (available: boolean) => void }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const note = draft.trim();

  useEffect(() => {
    let active = true;
    void loadStudyMemory(userId).then(memory => {
      if (!active) return;
      setSaved(memory);
      setDraft(memory);
      onAvailable(Boolean(memory));
    }).catch(() => {
      if (active) setStatus('No se pudo cargar tu memoria de estudio.');
    });
    return () => { active = false; };
  }, [userId, onAvailable, loadAttempt]);

  return <details className="study-memory">
    <summary>Memoria de estudio</summary>
    <p className="assistant-status" id="study-memory-help">Guarda tus metas, tu disponibilidad y cómo prefieres aprender. Decide en cada consulta si AdamIA puede usar esta nota.</p>
    {saved === null ? <>
      {status ? <button type="button" className="button secondary" onClick={() => { setStatus(''); setLoadAttempt(value => value + 1); }}>Reintentar</button> : <p role="status">Cargando memoria…</p>}
    </> : <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (pending || note === saved) return;
      setPending(true);
      setStatus('');
      try {
        await saveStudyMemory(userId, note);
        setSaved(note);
        setDraft(note);
        onAvailable(Boolean(note));
        setStatus(note ? 'Memoria guardada.' : 'Memoria eliminada.');
      } catch {
        setStatus('No se pudo guardar tu memoria. Vuelve a intentarlo.');
      } finally {
        setPending(false);
      }
    }}>
      <label htmlFor="study-memory-note">Mi nota de estudio</label>
      <textarea id="study-memory-note" aria-describedby="study-memory-help" rows={3} maxLength={1200} value={draft}
        disabled={pending} onChange={event => { setDraft(event.target.value); setStatus(''); }}/>
      <button className="button secondary" type="submit" disabled={pending || note === saved}>{note || !saved ? 'Guardar memoria' : 'Eliminar memoria'}</button>
    </form>}
    {status && <p className="assistant-status" role="status">{status}</p>}
  </details>;
}
