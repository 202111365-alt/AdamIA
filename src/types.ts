export type Status='Pendiente'|'En progreso'|'Completada';export type Priority='Alta'|'Media'|'Baja';
export type CourseProgressMetric = keyof typeof import('./academic/calculations').courseProgressLabels;
export interface Course{id:string;name:string;teacher:string;progress:number;progressMetric:CourseProgressMetric;color:string;favorite:boolean;description:string;units:string[];grade:number|null;hasGrades:boolean;completedTasks:number;taskCount:number;passingGrade?:number|null;academicClassId?:string}
export interface Task{id:string;title:string;courseId:string;due:string;priority:Priority;status:Status;progress:number}
export interface EventItem{id:string;title:string;date:string;time:string;type:'Clase'|'Examen'|'Tarea'|'Estudio';courseId?:string;taskId?:string;academicPost?:import('./academic/shared-coursework').ClassPost;source?:'assistant'}
export interface Resource {
  id: string;
  title: string;
  courseId: string;
  type: import('./academic/resources').ResourceType;
  favorite: boolean;
  url?: string;
  attachment?: { path: string; name: string };
}
export interface Grade { id: string; courseId: string; title: string; score: number; weight: number; assessedOn: string; assessmentId?: string }
export interface StudySession { id: string; date: string; minutes: number }
export interface Reminder { id: string; taskId: string; remindAt: string; dismissedAt?: string }
export interface Thread { id: string; title: string; createdAt: string; lastActivityAt?: string }
export interface Message { id: string; threadId: string; role: 'user' | 'assistant'; content: string; createdAt: string; agentExecution?: import('./academic/agent-execution').AgentExecution }
export interface Profile {
  name: string;
  email: string;
  semester: string;
  notifications: boolean;
  theme: 'dark' | 'light';
  accent: string | null;
  sidebarPinned: boolean;
  passingGrade: number;
  chatAcademic: boolean;
  chatHistory: boolean;
  chatStudyMemory: boolean;
}
export interface AppData {
  profile: Profile;
  courses: Course[];
  tasks: Task[];
  events: EventItem[];
  resources: Resource[];
  grades: Grade[];
  studySessions: StudySession[];
  reminders: Reminder[];
  classPosts?: import('./academic/shared-coursework').ClassPost[];
  assessments?: import('./academic/shared-coursework').Assessment[];
  attendance?: import('./academic/shared-coursework').Attendance[];
  recommendations?: import('./academic/shared-coursework').Recommendation[];
  studyHours: number;
  weekly: number[];
}
