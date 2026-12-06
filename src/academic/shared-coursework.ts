export const postLabels = { task: 'Tarea', exam: 'Examen', announcement: 'Anuncio', material: 'Material' } as const;
export type PostKind = keyof typeof postLabels;

export interface ClassPost {
  id: string;
  academic_class_id: string;
  kind: PostKind;
  title: string;
  description: string;
  due_on: string | null;
  starts_at: string | null;
  url: string | null;
  created_at: string;
}

export interface Assessment {
  id: string;
  academic_class_id: string;
  title: string;
  weight: number;
  assessed_on: string;
}

export interface Attendance {
  course_id: string;
  sessions: number;
  absences: number;
  late: number;
}

export interface Recommendation { id: string; course_id: string; advice: string; created_at: string }

export const assessmentColumns = 'id,academic_class_id,title,weight,assessed_on';
export const classPostColumns = 'id,academic_class_id,kind,title,description,due_on,starts_at,url,created_at';
export type PublicationDraft = Omit<ClassPost, 'academic_class_id' | 'id' | 'created_at'>;
