import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { academicData, academicRepository, loadAcademicRows, type AcademicField } from './academic/repository';
import { supabase } from './supabase';
import type { AppData, EventItem, Profile, Reminder, Resource, StudySession, Task } from './types';

type Mutation = Promise<boolean>;
interface Store {
  data: AppData;
  error: string;
  pending: boolean;
  clearError: () => void;
  toggleCourseFavorite: (id: string, favorite: boolean) => Mutation;
  saveCourseGoal: (id: string, goal: number | null) => Mutation;
  saveTask: (task: Task) => Mutation;
  deleteTask: (id: string) => Mutation;
  saveEvent: (event: EventItem) => Mutation;
  deleteEvent: (id: string) => Mutation;
  saveResource: (resource: Resource) => Mutation;
  deleteResource: (id: string) => Mutation;
  saveStudy: (study: StudySession) => Mutation;
  deleteStudy: (id: string) => Mutation;
  saveReminder: (reminder: Pick<Reminder, 'taskId' | 'remindAt'>) => Mutation;
  dismissReminder: (id: string) => Mutation;
  updateProfile: (profile: Partial<Profile>) => Mutation;
  refresh: () => Promise<boolean>;
}

const Context = createContext<Store | null>(null);

export function DataProvider({ children, user }: { children: ReactNode; user: User }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const operations = useRef(0);
  const rows = useRef<Awaited<ReturnType<typeof loadAcademicRows>> | undefined>(undefined);
  const refreshQueue = useRef(Promise.resolve());
  const mounted = useRef(false);
  const refresh = useCallback((fields?: readonly AcademicField[]) => {
    const next = refreshQueue.current.then(async () => {
      if (!mounted.current) return false;
      try {
        const fresh = await loadAcademicRows(user, rows.current, fields);
        if (mounted.current) {
          rows.current = fresh;
          setData(academicData(user, fresh));
        }
        return true;
      } catch {
        if (mounted.current) setError('No se pudieron cargar los datos académicos. Revisa la conexión e inténtalo de nuevo.');
        return false;
      }
    });
    refreshQueue.current = next.then(() => undefined);
    return next;
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const onFocus = () => { if (!operations.current) void refresh(); };
    window.addEventListener('focus', onFocus);
    const syncGrades = () => { if (rows.current) void refresh(['courses', 'grades']); };
    const timer = window.setInterval(syncGrades, 30000);
    const syncClasswork = window.setInterval(() => {
      if (rows.current?.courses.some(course => course.academic_class_id) && !operations.current && !document.hidden) {
        void refresh(['classPosts', 'assessments', 'attendance', 'recommendations']);
      }
    }, 8000);
    let scheduled: number | undefined;
    const onAcademicChange = () => {
      window.clearTimeout(scheduled);
      scheduled = window.setTimeout(syncGrades, 100);
    };
    const ownerFilter = `user_id=eq.${user.id}`;
    const channel = supabase?.channel(`academic-assignments:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'adam_courses', filter: ownerFilter }, onAcademicChange)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'adam_grades', filter: ownerFilter }, onAcademicChange)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'adam_grades', filter: ownerFilter }, onAcademicChange)
      .subscribe(status => { if (status === 'SUBSCRIBED') syncGrades(); });
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
      window.clearInterval(syncClasswork);
      window.clearTimeout(scheduled);
      if (channel) void supabase?.removeChannel(channel);
      mounted.current = false;
    };
  }, [refresh, user.id]);

  useEffect(() => {
    if (data) document.documentElement.dataset.theme = data.profile.theme;
  }, [data?.profile.theme]);

  const value = useMemo<Store | null>(() => {
    if (!data) return null;

    const write = async (fields: readonly AcademicField[], operation: () => Promise<unknown>, onRefreshFailure?: () => void) => {
      operations.current++;
      setPending(true);
      setError('');
      try {
        await operation();
        const loaded = await refresh(fields);
        if (!loaded && mounted.current) {
          onRefreshFailure?.();
          setError('El cambio se guardó, pero no se pudo actualizar la vista. Pulsa Reintentar para cargar los datos.');
        }
        return true;
      } catch (reason) {
        const message = typeof reason === 'object' && reason && 'message' in reason ? String(reason.message) : '';
        const detail = message.includes('ADAM_PESO_MAXIMO') ? 'El peso total de las evaluaciones del curso no puede superar el 100 %.'
          : message === 'ADAM_REGISTRO_NO_DISPONIBLE' ? 'Este registro ya no está disponible. Actualiza la vista e inténtalo de nuevo.'
          : 'No se pudo guardar el cambio. Revisa la conexión e inténtalo de nuevo.';
        if (mounted.current) setError(detail);
        return false;
      } finally {
        operations.current--;
        if (mounted.current) setPending(operations.current > 0);
      }
    };
    return {
      data, error, pending, clearError: () => setError(''), refresh,
      toggleCourseFavorite: (id, favorite) => write(['courses'], () => academicRepository.toggleCourseFavorite(id, favorite)),
      saveCourseGoal: (id, goal) => write(['courses'], () => academicRepository.saveCourseGoal(id, goal)),
      saveTask: task => write(['tasks', 'events', 'assistantEvents'], () => academicRepository.saveTask(task)),
      deleteTask: id => write(['tasks', 'events', 'reminders', 'assistantEvents'], () => academicRepository.deleteTask(id)),
      saveEvent: event => write(['events', 'assistantEvents'], () => academicRepository.saveEvent(event)),
      deleteEvent: id => write(['events', 'assistantEvents'], () => academicRepository.deleteEvent(id)),
      saveResource: resource => write(['resources'], () => academicRepository.saveResource(resource)),
      deleteResource: id => write(['resources'], () => academicRepository.deleteResource(id)),
      saveStudy: study => write(['study'], () => academicRepository.saveStudy(study)),
      deleteStudy: id => write(['study'], () => academicRepository.deleteStudy(id)),
      saveReminder: reminder => write(['reminders'], () => academicRepository.saveReminder(reminder)),
      dismissReminder: id => write(['reminders'], () => academicRepository.dismissReminder(id)),
      updateProfile: profile => write(['preference'], () => academicRepository.updateProfile(user.id, profile), () => {
        const name = profile.name;
        if (name !== undefined) {
          setData(current => current && { ...current, profile: { ...current.profile, name } });
        }
      }),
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
