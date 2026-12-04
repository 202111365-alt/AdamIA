import type { User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { addDays, asDate, dateKey } from '../dates';
import { gradeSummary } from './calculations';
import { normalizeProfileName } from './profile-name';
import type { AgentExecution } from './agent-execution';
import type { AppData, Course, EventItem, Grade, Profile, Reminder, Resource, StudySession, Task } from '../types';

type Row<T> = { user_id: string } & T;
type PreferenceRow = Row<Pick<Profile, 'name' | 'semester' | 'notifications' | 'theme' | 'accent'> & {
  sidebar_pinned: boolean; passing_grade: number; chat_academic: boolean; chat_history: boolean; chat_study_memory: boolean;
}>;
type CourseRow = Row<Omit<Course, 'progress' | 'grade' | 'passingGrade'> & { passing_grade?: number | null }>;
type TaskRow = Row<Omit<Task, 'courseId'> & { course_id: string | null }>;
type EventRow = Row<Omit<EventItem, 'courseId' | 'taskId'> & { course_id: string | null; task_id: string | null }>;
type ResourceRow = Row<Omit<Resource, 'courseId'> & { course_id: string | null }>;
type GradeRow = Row<Pick<Grade, 'id' | 'title' | 'score' | 'weight'> & { course_id: string; assessed_on: string }>;
type ReminderRow = Row<{ id: string; task_id: string; remind_at: string; dismissed_at: string | null }>;
type ThreadRow = Row<{ id: string; title: string; created_at: string }>;
type MessageRow = Row<{ id: string; thread_id: string; role: 'user' | 'assistant'; content: string; created_at: string; agent_execution?: AgentExecution | null }>;
export interface SavedMessage { threadId: string; messageId: string }

function client() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}

async function result<T>(request: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>) {
  const { data, error } = await request;
  if (error) throw error;
  return data as T;
}

const pageSize = 500;

async function allRows<T>(request: (from: number, to: number) => Parameters<typeof result<T[]>>[0]) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await result<T[]>(request(offset, offset + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function changed(request: Parameters<typeof result<Record<string, unknown>>>[0]) {
  if (!await result(request)) throw new Error('ADAM_REGISTRO_NO_DISPONIBLE');
}

const remove = (table: string, id: string) => changed(client().from(table).delete().eq('id', id).select('id').maybeSingle());

function defaultProfile(user: User): Profile {
  return {
    name: '', email: user.email || '', semester: '', theme: 'dark', notifications: true,
    sidebarPinned: false, accent: null, passingGrade: 11, chatAcademic: false, chatHistory: false, chatStudyMemory: false,
  };
}

export async function loadAcademicData(user: User): Promise<AppData> {
  const db = client();
  const owned = (table: string) => db.from(table).select('*').eq('user_id', user.id);
  const list = <T,>(table: string, orders: [column: string, ascending?: boolean][]) => allRows<T>((from, to) => {
    const query = owned(table);
    for (const [column, ascending = true] of orders) query.order(column, { ascending });
    return query.order('id').range(from, to);
  });
  const [preference, courseRows, taskRows, eventRows, resourceRows, gradeRows, studySessions, reminderRows, threadRows, messageRows] = await Promise.all([
    result<PreferenceRow | null>(owned('adam_preferences').maybeSingle()),
    list<CourseRow>('adam_courses', [['created_at', false]]),
    list<TaskRow>('adam_tasks', [['due']]),
    list<EventRow>('adam_events', [['date'], ['time']]),
    list<ResourceRow>('adam_resources', [['created_at', false]]),
    list<GradeRow>('adam_grades', [['assessed_on']]),
    list<StudySession>('adam_study_sessions', [['date']]),
    list<ReminderRow>('adam_reminders', [['remind_at']]),
    list<ThreadRow>('adam_threads', [['created_at', false]]),
    list<MessageRow>('adam_messages', [['created_at']]),
  ]);
  const profile = defaultProfile(user);
  if (preference) {
    Object.assign(profile, {
      name: normalizeProfileName(preference.name), semester: preference.semester, theme: preference.theme,
      notifications: preference.notifications, accent: preference.accent,
      sidebarPinned: preference.sidebar_pinned, passingGrade: Number(preference.passing_grade),
      chatAcademic: preference.chat_academic === true, chatHistory: preference.chat_history === true,
      chatStudyMemory: preference.chat_study_memory === true,
    });
  }
  const tasks = taskRows.map(({ id, title, course_id, due, priority, status, progress }) => ({
    id, title, courseId: course_id || '', due, priority, status, progress,
  }));
  const grades = gradeRows.map(({ id, course_id, title, score, weight, assessed_on }) => ({
    id, title, courseId: course_id, score: Number(score), weight: Number(weight), assessedOn: assessed_on,
  }));
  const courses = courseRows.map(({ id, name, teacher, color, favorite, description, units, passing_grade }) => {
    const courseTasks = tasks.filter(task => task.courseId === id);
    return {
      id, name, teacher, color, favorite, description, units, passingGrade: passing_grade == null ? passing_grade : Number(passing_grade),
      progress: courseTasks.length ? Math.round(courseTasks.filter(task => task.status === 'Completada').length * 100 / courseTasks.length) : 0,
      grade: gradeSummary(grades.filter(grade => grade.courseId === id), 0).average,
    };
  });
  const minutesByDay = new Map<string, number>();
  for (const study of studySessions) minutesByDay.set(study.date, (minutesByDay.get(study.date) || 0) + study.minutes);
  const today = new Date();
  const weekly = studySessions.length ? Array.from({ length: 7 }, (_, day) => minutesByDay.get(dateKey(addDays(today, day - 6))) || 0) : [];
  const scoresByDay = new Map<string, Grade[]>();
  for (const grade of grades) {
    const scores = scoresByDay.get(grade.assessedOn) || [];
    scores.push(grade);
    scoresByDay.set(grade.assessedOn, scores);
  }
  const formatDay = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short' });
  return {
    profile, courses, tasks, grades, studySessions, weekly,
    studyHours: Math.round(studySessions.reduce((sum, study) => sum + study.minutes, 0) / 6) / 10,
    gradeHistory: [...scoresByDay].map(([date, scores]) => ({
      label: formatDay.format(asDate(date)), value: Math.round((gradeSummary(scores, 0).average ?? 0) * 100) / 100,
    })),
    events: eventRows.map(({ id, title, date, time, type, course_id, task_id }) => ({
      id, title, date, time: time.slice(0, 5), type, courseId: course_id || undefined, taskId: task_id || undefined,
    })),
    resources: resourceRows.map(({ id, title, course_id, type, favorite, url, content }) => ({
      id, title, courseId: course_id || '', type, favorite, url: url || undefined, content: content || undefined,
    })),
    reminders: reminderRows.map(({ id, task_id, remind_at, dismissed_at }) => ({
      id, taskId: task_id, remindAt: remind_at, dismissedAt: dismissed_at || undefined,
    })),
    threads: threadRows.map(({ id, title, created_at }) => ({ id, title, createdAt: created_at })),
    messages: messageRows.map(({ id, thread_id, role, content, created_at, agent_execution }) => ({
      id, threadId: thread_id, role, content, createdAt: created_at, agentExecution: agent_execution ?? undefined,
    })),
  };
}

export const academicRepository = {
  saveCourse: ({ id, name, teacher, color, favorite, description, units }: Course) =>
    result(client().from('adam_courses').upsert({ id, name, teacher, color, favorite, description, units })),
  deleteCourse: (id: string) => remove('adam_courses', id),
  saveCourseGoal: (id: string, goal: number | null) => changed(client().from('adam_courses').update({ passing_grade: goal }).eq('id', id).select('id').maybeSingle()),
  saveTask: ({ id, title, courseId, due, priority, status, progress }: Task) =>
    result(client().from('adam_tasks').upsert({ id, course_id: courseId || null, title, due, priority, status, progress })),
  deleteTask: (id: string) => remove('adam_tasks', id),
  saveEvent: ({ id, title, courseId, date, time, type }: EventItem) =>
    result(client().from('adam_events').upsert({ id, title, course_id: courseId || null, date, time, type })),
  deleteEvent: (id: string) => remove('adam_events', id),
  saveResource: ({ id, title, courseId, type, favorite, url, content }: Resource) =>
    result(client().from('adam_resources').upsert({ id, title, course_id: courseId || null, type, favorite, url: url || null, content: content || null })),
  deleteResource: (id: string) => remove('adam_resources', id),
  saveGrade: ({ id, courseId, title, score, weight, assessedOn }: Grade) =>
    result(client().from('adam_grades').upsert({ id, course_id: courseId, title, score, weight, assessed_on: assessedOn })),
  deleteGrade: (id: string) => remove('adam_grades', id),
  saveStudy: ({ id, date, minutes }: StudySession) => result(client().from('adam_study_sessions').upsert({ id, date, minutes })),
  deleteStudy: (id: string) => remove('adam_study_sessions', id),
  saveReminder: ({ taskId, remindAt }: Pick<Reminder, 'taskId' | 'remindAt'>) =>
    result(client().from('adam_reminders').upsert({ task_id: taskId, remind_at: remindAt, dismissed_at: null }, { onConflict: 'user_id,task_id' })),
  dismissReminder: (id: string) =>
    changed(client().from('adam_reminders').update({ dismissed_at: new Date().toISOString() }).eq('id', id).select('id').maybeSingle()),
  updateProfile: (id: string, profile: Partial<Profile>) =>
    result(client().from('adam_preferences').upsert({
      user_id: id, name: profile.name, semester: profile.semester, theme: profile.theme,
      notifications: profile.notifications, accent: profile.accent, sidebar_pinned: profile.sidebarPinned, passing_grade: profile.passingGrade,
      chat_academic: profile.chatAcademic, chat_history: profile.chatHistory, chat_study_memory: profile.chatStudyMemory,
    }, { defaultToNull: false })),
  saveMessage: (threadId: string | null, content: string) =>
    result<SavedMessage>(client().rpc('adam_add_message', { requested_thread: threadId, message_text: content })),
  deleteThread: (id: string) => remove('adam_threads', id),
};
