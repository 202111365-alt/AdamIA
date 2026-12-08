import type { User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { readPages, readResult as result } from '../supabase-data';
import { addDays, dateKey } from '../dates';
import { gradeSummary } from './calculations';
import { courseColor } from './course-colors';
import { normalizeProfileName } from './profile-name';
import { allowsChatContext, type ChatPreferences } from './chat-permissions';
import { resourceFileError, resourceFileFormat } from './resources';
import { assessmentColumns, classPostColumns, type Assessment, type Attendance, type ClassPost, type Recommendation } from './shared-coursework';
import type { AppData, Course, EventItem, Grade, Profile, Reminder, Resource, StudySession, Task } from '../types';

type Row<T> = { user_id: string } & T;
type PreferenceRow = Row<Pick<Profile, 'name' | 'semester' | 'notifications' | 'theme' | 'accent'> & {
  sidebar_pinned: boolean; passing_grade: number;
} & ChatPreferences>;
type CourseRow = Row<Omit<Course, 'progress' | 'progressMetric' | 'grade' | 'passingGrade' | 'hasGrades' | 'completedTasks' | 'taskCount'> & {
  passing_grade?: number | null; academic_class_id?: string | null; teacher_record_id?: string | null;
}>;
type TaskRow = Row<Omit<Task, 'courseId'> & { course_id: string | null }>;
type EventRow = Row<Omit<EventItem, 'courseId' | 'taskId'> & { course_id: string | null; task_id: string | null }>;
type ResourceRow = Row<Omit<Resource, 'courseId' | 'type' | 'attachment'> & {
  course_id: string | null;
  type: Resource['type'] | 'Nota';
  attachment_path: string | null;
  attachment_name: string | null;
}>;
type GradeRow = Row<Pick<Grade, 'id' | 'title' | 'score' | 'weight'> & { course_id: string; assessed_on: string; assessment_id?: string | null }>;
type ReminderRow = Row<{ id: string; task_id: string; remind_at: string; dismissed_at: string | null }>;

function client() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}

async function changed(request: Parameters<typeof result<Record<string, unknown>>>[0]) {
  if (!await result(request)) throw new Error('ADAM_REGISTRO_NO_DISPONIBLE');
}

const remove = (table: string, id: string) => changed(client().from(table).delete().eq('id', id).select('id').maybeSingle());
const resourceBucket = () => client().storage.from('adam-study-resources');

async function discardResourceFile(path?: string) {
  if (path) await resourceBucket().remove([path]).catch(() => undefined);
}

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
  classPosts: ClassPost[];
  assessments: Assessment[];
  attendance: Attendance[];
  recommendations: Recommendation[];
  assistantEvents: { id: string }[];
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
  const classes = [...new Set(courses.flatMap(course => course.academic_class_id ? [course.academic_class_id] : []))];
  const membershipChanged = courses !== previous?.courses;
  const [classPosts, assessments, attendance, recommendations] = classes.length ? await Promise.all([
    membershipChanged || !previous || !fields || fields.includes('classPosts')
      ? readPages<ClassPost>((from, to) => db.from('adam_class_posts').select(classPostColumns).in('academic_class_id', classes).order('id').range(from, to)) : previous.classPosts,
    membershipChanged || !previous || !fields || fields.includes('assessments')
      ? readPages<Assessment>((from, to) => db.from('adam_assessments').select(assessmentColumns).in('academic_class_id', classes).order('assessed_on').order('id').range(from, to)) : previous.assessments,
    membershipChanged || !previous || !fields || fields.includes('attendance')
      ? readPages<Attendance>((from, to) => db.rpc('adam_attendance_for_student').order('course_id').range(from, to)) : previous.attendance,
    membershipChanged || !previous || !fields || fields.includes('recommendations')
      ? readPages<Recommendation>((from, to) => db.rpc('adam_recommendations_for_student').order('created_at', { ascending: false }).order('id').range(from, to)) : previous.recommendations,
  ]) : [[], [], [], []];
  const assistantEvents = !events.length ? [] : await read('assistantEvents', () => readPages<{ id: string }>((from, to) =>
    db.rpc('adam_assistant_calendar_ids').order('id').range(from, to)).catch(error => {
    if (error?.code === 'PGRST202') return [];
    throw error;
  }));
  return { preference, courses, tasks, events, resources, grades, study, reminders, classPosts, assessments, attendance, recommendations, assistantEvents };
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
      chatAcademic: allowsChatContext(preference, 'chat_academic'),
      chatHistory: allowsChatContext(preference, 'chat_history'),
      chatStudyMemory: allowsChatContext(preference, 'chat_study_memory'),
    });
  }
  const tasks = taskRows.map(({ id, title, course_id, due, priority, status, progress }) => ({
    id, title, courseId: course_id || '', due, priority, status, progress,
  }));
  const grades = gradeRows.map(({ id, course_id, title, score, weight, assessed_on, assessment_id }) => ({
    id, title, courseId: course_id, score: Number(score), weight: Number(weight), assessedOn: assessed_on, assessmentId: assessment_id ?? undefined,
  }));
  const courses = courseRows.map(({ id, name, teacher, color, favorite, description, units, passing_grade, academic_class_id, teacher_record_id }): Course => {
    const courseTasks = tasks.filter(task => task.courseId === id);
    const completedTasks = courseTasks.filter(task => task.status === 'Completada').length;
    const courseGrades = grades.filter(grade => grade.courseId === id);
    const results = gradeSummary(courseGrades, 0);
    const progressMetric = academic_class_id || teacher_record_id ? 'evaluatedWeight' : 'completedTasks';
    return {
      id, name, teacher, color: courseColor(name) ?? color, favorite, description, units, academicClassId: academic_class_id ?? undefined,
      passingGrade: passing_grade == null ? passing_grade : Number(passing_grade),
      progressMetric,
      progress: progressMetric === 'evaluatedWeight' ? results.weight : courseTasks.length
        ? Math.round(completedTasks * 100 / courseTasks.length) : 0,
      completedTasks, taskCount: courseTasks.length,
      grade: results.average, hasGrades: courseGrades.length > 0,
    };
  });
  const minutesByDay = new Map<string, number>();
  for (const study of studySessions) minutesByDay.set(study.date, (minutesByDay.get(study.date) || 0) + study.minutes);
  const today = new Date();
  const weekly = studySessions.length ? Array.from({ length: 7 }, (_, day) => minutesByDay.get(dateKey(addDays(today, day - 6))) || 0) : [];
  const academicEvents = rows.classPosts.flatMap((post): EventItem[] => {
    const course = courses.find(item => item.academicClassId === post.academic_class_id);
    return course && post.due_on && (post.kind === 'task' || post.kind === 'exam') ? [{
      id: post.id, title: post.title, courseId: course.id, date: post.due_on,
      time: post.starts_at?.slice(0, 5) ?? '23:59', type: post.kind === 'task' ? 'Tarea' : 'Examen', academicPost: post,
    }] : [];
  });
  const assistantEventIds = new Set(rows.assistantEvents.map(event => event.id));
  return {
    profile, courses, tasks, grades, studySessions, weekly,
    classPosts: rows.classPosts, assessments: rows.assessments, attendance: rows.attendance, recommendations: rows.recommendations,
    studyHours: Math.round(studySessions.reduce((sum, study) => sum + study.minutes, 0) / 6) / 10,
    events: [...academicEvents, ...eventRows.map(({ id, title, date, time, type, course_id, task_id }) => ({
      id, title, date, time: time.slice(0, 5), type, courseId: course_id || undefined, taskId: task_id || undefined,
      source: assistantEventIds.has(id) ? 'assistant' as const : undefined,
    }))],
    resources: resourceRows.flatMap(({ id, title, course_id, type, favorite, url, attachment_path, attachment_name }) => type === 'Nota' ? [] : [{
      id, title, courseId: course_id || '', type, favorite, url: url || undefined,
      attachment: attachment_path && attachment_name ? { path: attachment_path, name: attachment_name } : undefined,
    }]),
    reminders: reminderRows.map(({ id, task_id, remind_at, dismissed_at }) => ({
      id, taskId: task_id, remindAt: remind_at, dismissedAt: dismissed_at || undefined,
    })),
  };
}

export const academicRepository = {
  observeGrades(userId: string, onChange: () => void, onReady: () => void) {
    const filter = `user_id=eq.${userId}`;
    const channel = supabase?.channel(`academic-assignments:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'adam_courses', filter }, onChange)
      // A teacher removing a score updates this student's course in the same transaction.
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'adam_courses', filter }, onChange)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'adam_grades', filter }, onChange)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'adam_grades', filter }, onChange)
      .subscribe(status => { if (status === 'SUBSCRIBED') onReady(); });
    return () => { if (channel) void supabase?.removeChannel(channel); };
  },
  toggleCourseFavorite: (id: string, favorite: boolean) =>
    changed(client().from('adam_courses').update({ favorite }).eq('id', id).select('id').maybeSingle()),
  saveCourseGoal: (id: string, goal: number | null) => changed(client().from('adam_courses').update({ passing_grade: goal }).eq('id', id).select('id').maybeSingle()),
  saveTask: ({ id, title, courseId, due, priority, status, progress }: Task) =>
    result(client().from('adam_tasks').upsert({ id, course_id: courseId || null, title, due, priority, status, progress })),
  deleteTask: (id: string) => remove('adam_tasks', id),
  saveEvent: ({ id, title, courseId, date, time, type }: EventItem) =>
    result(client().from('adam_events').upsert({ id, title, course_id: courseId || null, date, time, type })),
  deleteEvent: (id: string) => remove('adam_events', id),
  async saveResource(userId: string, resource: Resource, file?: File, previous?: Resource) {
    const { id, title, courseId, type, favorite, url } = resource;
    const previousPath = previous?.attachment?.path;
    let attachment = resource.attachment;
    let uploadedPath: string | undefined;
    try {
      if (file) {
        const format = resourceFileFormat(type, file.name);
        if (!format || resourceFileError(type, file)) throw new Error('Archivo no válido.');
        uploadedPath = `${userId}/${id}/${crypto.randomUUID()}.${format.extension}`;
        await result(resourceBucket().upload(uploadedPath, file, { contentType: format.contentType }));
        attachment = { path: uploadedPath, name: file.name };
      }
      const values = { title, course_id: courseId || null, type, favorite, url: url || null,
        attachment_path: attachment?.path || null, attachment_name: attachment?.name || null };
      const table = client().from('adam_resources');
      if (previous) {
        const update = table.update(values).eq('id', id);
        await changed((previousPath ? update.eq('attachment_path', previousPath) : update.is('attachment_path', null)).select('id').maybeSingle());
      } else {
        await result(table.insert({ id, ...values }));
      }
    } catch (error) {
      await discardResourceFile(uploadedPath);
      throw error;
    }
    if (previousPath !== attachment?.path) await discardResourceFile(previousPath);
  },
  async deleteResource(id: string) {
    const removed = await result<{ attachment_path: string | null } | null>(
      client().from('adam_resources').delete().eq('id', id).select('attachment_path').maybeSingle(),
    );
    if (!removed) throw new Error('ADAM_REGISTRO_NO_DISPONIBLE');
    await discardResourceFile(removed.attachment_path || undefined);
  },
  async resourceDownloadUrl(attachment: NonNullable<Resource['attachment']>) {
    const { signedUrl } = await result<{ signedUrl: string }>(
      resourceBucket().createSignedUrl(attachment.path, 120, { download: attachment.name }),
    );
    return signedUrl;
  },
  saveStudy: ({ id, date, minutes }: StudySession) => result(client().from('adam_study_sessions').upsert({ id, date, minutes })),
  deleteStudy: (id: string) => remove('adam_study_sessions', id),
  saveReminder: ({ taskId, remindAt }: Pick<Reminder, 'taskId' | 'remindAt'>) =>
    result(client().from('adam_reminders').upsert({ task_id: taskId, remind_at: remindAt, dismissed_at: null }, { onConflict: 'user_id,task_id' })),
  dismissReminder: (id: string) =>
    changed(client().from('adam_reminders').update({ dismissed_at: new Date().toISOString() }).eq('id', id).select('id').maybeSingle()),
  async updateProfile(id: string, profile: Partial<Profile>) {
    const table = client().from('adam_preferences');
    const options = { defaultToNull: false };
    const fields = {
      user_id: id, name: profile.name, semester: profile.semester, theme: profile.theme,
      notifications: profile.notifications, accent: profile.accent, sidebar_pinned: profile.sidebarPinned, passing_grade: profile.passingGrade,
    };
    const { chatAcademic, chatHistory, chatStudyMemory } = profile;
    if (chatAcademic === undefined || chatHistory === undefined || chatStudyMemory === undefined) return result(table.upsert(fields, options));
    const withPrivacy = { ...fields, chat_academic: chatAcademic, chat_history: chatHistory, chat_study_memory: chatStudyMemory };
    const { data, error } = await table.upsert({ ...withPrivacy, chat_consent: true }, options);
    if (!error) return data;
    if (error.code !== 'PGRST204' || !error.message.includes('chat_consent')) throw error;
    return result(table.upsert(withPrivacy, options));
  },
};
