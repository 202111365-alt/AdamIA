import { clockTime, studyActivities, type StudyBlock } from './agent-advisor.ts';
import type { Intent, prepareCore } from './core.ts';

export type StudyBlocks = StudyBlock[];
export type PrepareActions = (intents: Intent[]) => ReturnType<typeof prepareCore>;

export async function prepareStudyFollowup(blocks: StudyBlocks, prepare: PrepareActions) {
  const intents: Intent[] = blocks.flatMap(block => {
    const name = block.courseName.slice(0, 120);
    const period = `${clockTime(block.start)}–${clockTime(block.end)}`;
    return [
      { entity: 'event', operation: 'create', fields: { title: `Estudio ${period} · ${name}`, course_id: block.courseId,
        date: block.date, time: clockTime(block.start), type: 'Estudio' } },
      { entity: 'task', operation: 'create', fields: { title: `${studyActivities[block.activity ?? 'practice']} · ${name}`, course_id: block.courseId,
        due: block.date, priority: 'Alta' } },
    ];
  });
  const prepared = await prepare(intents);
  if (!prepared.proposal || prepared.proposal.actions.length !== intents.length) return { ...prepared, proposal: null };
  const schedule = blocks.map(({ date, start, end }) => ({ date, start: clockTime(start), end: clockTime(end) }));
  return { ...prepared, proposal: { ...prepared.proposal, study_schedule: schedule } };
}
