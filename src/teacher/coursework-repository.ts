import { supabase } from '../supabase';
import { readPages, readResult } from '../supabase-data';
import { assessmentColumns, classPostColumns, type Assessment, type ClassPost, type PublicationDraft } from '../academic/shared-coursework';

export type TeachingClass = { id: string; name: string };
export type AssessmentScore = { record_id: string; assessment_id: string; score: number };
export type Classwork = { posts: ClassPost[]; assessments: Assessment[]; scores: AssessmentScore[] };

function db() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}

export async function loadClasswork(id: string): Promise<Classwork> {
  const [posts, evaluations] = await Promise.all([
    readPages<ClassPost>((from, to) => db().from('adam_class_posts').select(classPostColumns)
      .eq('academic_class_id', id).order('created_at', { ascending: false }).order('id').range(from, to)),
    loadClassAssessments(id),
  ]);
  return { posts, ...evaluations };
}

export async function loadClassAssessments(classId: string, recordId?: string) {
  const [assessments, scores] = await Promise.all([
    readPages<Assessment>((from, to) => db().from('adam_assessments').select(assessmentColumns)
      .eq('academic_class_id', classId).order('assessed_on').order('id').range(from, to)),
    readPages<AssessmentScore>((from, to) => {
      const query = db().rpc('adam_scores_for_teacher', { requested_class: classId });
      return (recordId ? query.eq('record_id', recordId) : query).order('record_id').order('assessment_id').range(from, to);
    }),
  ]);
  return { assessments, scores };
}

export async function savePublication(id: string, values: PublicationDraft, existing?: string) {
  const posts = db().from('adam_class_posts');
  const query = existing ? posts.update(values).eq('academic_class_id', id).eq('id', existing)
    : posts.insert({ ...values, academic_class_id: id });
  return readResult(query.select('id').single());
}

export function deletePublication(classId: string, id: string) {
  return readResult(db().from('adam_class_posts').delete().eq('academic_class_id', classId).eq('id', id).select('id').single());
}

export function enrollStudent(course: TeachingClass, name: string, email: string) {
  return readResult(db().from('adam_teacher_records').insert({ academic_class_id: course.id, course: course.name, name, email }));
}

export function addAssessment(classId: string, assessment: Omit<Assessment, 'academic_class_id' | 'id'>) {
  return readResult(db().from('adam_assessments').insert({ ...assessment, academic_class_id: classId }));
}

export function saveScore(assessment: string, record: string, score: number) {
  return readResult(db().rpc('adam_save_assessment_score', { requested_assessment: assessment, requested_record: record, requested_score: score }));
}

export function removeScore(assessment: string, record: string, expectedScore: number) {
  return readResult(db().rpc('adam_remove_assessment_score', {
    requested_assessment: assessment, requested_record: record, expected_score: expectedScore,
  }));
}

export function shareRecommendation(recordId: string, advice: string) {
  return readResult(db().from('adam_student_recommendations').insert({ record_id: recordId, advice }));
}
