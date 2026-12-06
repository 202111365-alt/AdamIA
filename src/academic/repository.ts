import type { User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { readPages, readResult as result } from '../supabase-data';
import { addDays, asDate, dateKey } from '../dates';
import { gradeSummary } from './calculations';
import { normalizeProfileName } from './profile-name';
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

function client() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}

async function changed(request: Parameters<typeof result<Record<string, unknown>>>[0]) {
  if (!await result(request)) throw new Error('ADAM_REGISTRO_NO_DISPONIBLE');
}

const remove = (table: string, id: string) => changed(client().from(table).delete().eq('id', id).select('id').maybeSingle());

function defaultProfile(user: User): Profile {
  return {
    name: '', email: user.email || '', semester: '', theme: 'light', notifications: true,
    sidebarPinned: false, accent: null, passingGrade: 11, chatAcademic: false, chatHistory: false, chatStudyMemory: false,
  };
}

type AcademicRows = {
  preference: PreferenceRow | null;
  courses: CourseRow[];
  tasks: TaskRow[];
  events: EventRow[];
  resources: ResourceRow[];
  grades: GradeRow[];
  study: StudySession[];
  reminders: ReminderRow[];
};
export type AcademicField = keyof AcademicRows;

export async function loadAcademicRows(user: User, previous?: AcademicRows, fields?: readonly AcademicField[]): Promise<AcademicRows> {
  const db = client();
  const owned = (table: string) => db.from(table).select('*').eq('user_id', user.id);
  const list = <T,>(table: string, orders: [column: string, ascending?: boolean][]) => readPages<T>((from, to) => {
    const query = owned(table);
    for (const [column, ascending = true] of orders) query.order(column, { ascending });
    return query.order('id').range(from, to);
  });
  const read = <K extends AcademicField>(field: K, load: () => Promise<AcademicRows[K]>) =>
    previous && fields && !fields.includes(field) ? previous[field] : load();
  const [preference, courses, tasks, events, resources, grades, study, reminders] = await Promise.all([
    read('preference', () => result<PreferenceRow | null>(owned('adam_preferences').maybeSingle())),
    read('courses', () => list<CourseRow>('adam_courses', [['created_at', false]])),
    read('tasks', () => list<TaskRow>('adam_tasks', [['due']])),
    read('events', () => list<EventRow>('adam_events', [['date'], ['time']])),
    read('resources', () => list<ResourceRow>('adam_resources', [['created_at', false]])),
    read('grades', () => list<GradeRow>('adam_grades', [['assessed_on']])),
    read('study', () => list<StudySession>('adam_study_sessions', [['date']])),
    read('reminders', () => list<ReminderRow>('adam_reminders', [['remind_at']])),
  ]);
  return { preference, courses, tasks, events, resources, grades, study, reminders };
}

export function academicData(user: User, rows: AcademicRows): AppData {
  const { preference, courses: courseRows, tasks: taskRows, events: eventRows, resources: resourceRows,
    grades: gradeRows, study: studySessions, reminders: reminderRows } = rows;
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
  };
}

export const academicRepository = {
  toggleCourseFavorite: (id: string, favorite: boolean) =>
    changed(client().from('adam_courses').update({ favorite }).eq('id', id).select('id').maybeSingle()),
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
};
