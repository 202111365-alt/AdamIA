import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { academicRepository, loadAcademicData, type SavedMessage } from './academic/repository';
import type { AppData, Course, EventItem, Grade, Profile, Reminder, Resource, StudySession, Task } from './types';

type Mutation = Promise<boolean>;
interface Store {
  data: AppData;
  error: string;
  pending: boolean;
  clearError: () => void;
  saveCourse: (course: Course) => Mutation;
  saveTask: (task: Task) => Mutation;
  deleteTask: (id: string) => Mutation;
  saveEvent: (event: EventItem) => Mutation;
  deleteEvent: (id: string) => Mutation;
  saveResource: (resource: Resource) => Mutation;
  saveGrade: (grade: Grade) => Mutation;
  deleteGrade: (id: string) => Mutation;
  addStudy: (study: StudySession) => Mutation;
  saveReminder: (reminder: Pick<Reminder, 'taskId' | 'remindAt'>) => Mutation;
  dismissReminder: (id: string) => Mutation;
  updateProfile: (profile: Partial<Profile>) => Mutation;
  saveMessage: (threadId: string | null, content: string) => Promise<SavedMessage | null>;
  refresh: () => Promise<void>;
}

const Context = createContext<Store | null>(null);

export function DataProvider({ children, user }: { children: ReactNode; user: User }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const operations = useRef(0);
  const revision = useRef(0);
  const mounted = useRef(false);
  const refresh = useCallback(async () => {
    const version = ++revision.current;
    try {
      const fresh = await loadAcademicData(user);
      if (mounted.current && revision.current === version) setData(fresh);
    } catch {
      if (mounted.current && revision.current === version) setError('No se pudieron cargar los datos académicos. Revisa la conexión e inténtalo de nuevo.');
    }
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; revision.current++; };
  }, [refresh]);

  useEffect(() => {
    if (data) document.documentElement.dataset.theme = data.profile.theme;
  }, [data?.profile.theme]);

  const value = useMemo<Store | null>(() => {
    if (!data) return null;

    const persist = async <T,>(operation: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> => {
      operations.current++;
      setPending(true);
      setError('');
      try {
        const stored = await operation();
        await refresh();
        return { ok: true, value: stored };
      } catch (reason) {
        const message = typeof reason === 'object' && reason && 'message' in reason ? String(reason.message) : '';
        if (mounted.current) setError(message.includes('ADAM_PESO_MAXIMO')
          ? 'El peso total de las evaluaciones del curso no puede superar el 100 %. '
          : 'No se pudo guardar el cambio. Revisa la conexión e inténtalo de nuevo.');
        return { ok: false };
      } finally {
        operations.current--;
        if (mounted.current) setPending(operations.current > 0);
      }
    };
    const write = async (operation: () => Promise<unknown>) => (await persist(operation)).ok;

    return {
      data, error, pending, clearError: () => setError(''), refresh,
      saveCourse: course => write(() => academicRepository.saveCourse(course)),
      saveTask: task => write(() => academicRepository.saveTask(task)),
      deleteTask: id => write(() => academicRepository.deleteTask(id)),
      saveEvent: event => write(() => academicRepository.saveEvent(event)),
      deleteEvent: id => write(() => academicRepository.deleteEvent(id)),
      saveResource: resource => write(() => academicRepository.saveResource(resource)),
      saveGrade: grade => write(() => academicRepository.saveGrade(grade)),
      deleteGrade: id => write(() => academicRepository.deleteGrade(id)),
      addStudy: study => write(() => academicRepository.addStudy(study)),
      saveReminder: reminder => write(() => academicRepository.saveReminder(reminder)),
      dismissReminder: id => write(() => academicRepository.dismissReminder(id)),
      updateProfile: profile => write(() => academicRepository.updateProfile(user.id, profile)),
      saveMessage: async (threadId, content) => {
        const result = await persist(() => academicRepository.saveMessage(threadId, content));
        return result.ok ? result.value : null;
      },
    };
  }, [data, error, pending, refresh, user.id]);

  if (!value) return <main className="auth-shell"><section className="card auth-card">
    {error ? <><h1>Datos no disponibles</h1><p role="alert">{error}</p>
      <button className="button" onClick={() => { setError(''); void refresh(); }}>Reintentar</button>
      <a className="text-link" href="/cuenta">Volver a la cuenta</a></> : <p role="status">Cargando tu espacio académico…</p>}
  </section></main>;

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useOptionalData() {
  return useContext(Context);
}

export function useData() {
  const store = useOptionalData();
  if (!store) throw new Error('DataProvider is required');
  return store;
}

export const statusOf = (task: Task) => task.status !== 'Completada' && new Date(task.due + 'T23:59:59') < new Date() ? 'Vencida' : task.status;
