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
  deleteCourse: (id: string) => Mutation;
  saveCourseGoal: (id: string, goal: number | null) => Mutation;
  saveTask: (task: Task) => Mutation;
  deleteTask: (id: string) => Mutation;
  saveEvent: (event: EventItem) => Mutation;
  deleteEvent: (id: string) => Mutation;
  saveResource: (resource: Resource) => Mutation;
  deleteResource: (id: string) => Mutation;
  saveGrade: (grade: Grade) => Mutation;
  deleteGrade: (id: string) => Mutation;
  saveStudy: (study: StudySession) => Mutation;
  deleteStudy: (id: string) => Mutation;
  saveReminder: (reminder: Pick<Reminder, 'taskId' | 'remindAt'>) => Mutation;
  dismissReminder: (id: string) => Mutation;
  updateProfile: (profile: Partial<Profile>) => Mutation;
  saveMessage: (threadId: string | null, content: string) => Promise<SavedMessage | null>;
  deleteThread: (id: string) => Mutation;
  refresh: () => Promise<boolean>;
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
      return true;
    } catch {
      if (mounted.current && revision.current === version) setError('No se pudieron cargar los datos académicos. Revisa la conexión e inténtalo de nuevo.');
      return false;
    }
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const onFocus = () => { if (!operations.current) void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('focus', onFocus); mounted.current = false; revision.current++; };
  }, [refresh]);

  useEffect(() => {
    if (data) document.documentElement.dataset.theme = data.profile.theme;
  }, [data?.profile.theme]);

  const value = useMemo<Store | null>(() => {
    if (!data) return null;

    const persist = async <T,>(operation: () => Promise<T>): Promise<{ ok: true; value: T; refreshed: boolean } | { ok: false }> => {
      operations.current++;
      setPending(true);
      setError('');
      try {
        const stored = await operation();
        const refreshed = await refresh();
        if (!refreshed && mounted.current) setError('El cambio se guardó, pero no se pudo actualizar la vista. Pulsa Reintentar para cargar los datos.');
        return { ok: true, value: stored, refreshed };
      } catch (reason) {
        const message = typeof reason === 'object' && reason && 'message' in reason ? String(reason.message) : '';
        const detail = message.includes('ADAM_PESO_MAXIMO') ? 'El peso total de las evaluaciones del curso no puede superar el 100 %.'
          : message === 'ADAM_REGISTRO_NO_DISPONIBLE' ? 'Este registro ya no está disponible. Actualiza la vista e inténtalo de nuevo.'
          : 'No se pudo guardar el cambio. Revisa la conexión e inténtalo de nuevo.';
        if (mounted.current) setError(detail);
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
      deleteCourse: id => write(() => academicRepository.deleteCourse(id)),
      saveCourseGoal: (id, goal) => write(() => academicRepository.saveCourseGoal(id, goal)),
      saveTask: task => write(() => academicRepository.saveTask(task)),
      deleteTask: id => write(() => academicRepository.deleteTask(id)),
      saveEvent: event => write(() => academicRepository.saveEvent(event)),
      deleteEvent: id => write(() => academicRepository.deleteEvent(id)),
      saveResource: resource => write(() => academicRepository.saveResource(resource)),
      deleteResource: id => write(() => academicRepository.deleteResource(id)),
      saveGrade: grade => write(() => academicRepository.saveGrade(grade)),
      deleteGrade: id => write(() => academicRepository.deleteGrade(id)),
      saveStudy: study => write(() => academicRepository.saveStudy(study)),
      deleteStudy: id => write(() => academicRepository.deleteStudy(id)),
      saveReminder: reminder => write(() => academicRepository.saveReminder(reminder)),
      dismissReminder: id => write(() => academicRepository.dismissReminder(id)),
      updateProfile: async profile => {
        const result = await persist(() => academicRepository.updateProfile(user.id, profile));
        const name = profile.name;
        if (result.ok && !result.refreshed && name !== undefined && mounted.current) {
          setData(current => current && { ...current, profile: { ...current.profile, name } });
        }
        return result.ok;
      },
      saveMessage: async (threadId, content) => {
        const result = await persist(() => academicRepository.saveMessage(threadId, content));
        return result.ok ? result.value : null;
      },
      deleteThread: id => write(() => academicRepository.deleteThread(id)),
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
