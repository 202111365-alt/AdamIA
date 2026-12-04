import type { AgentExecution } from './academic/agent-execution';

export type Status='Pendiente'|'En progreso'|'Completada';export type Priority='Alta'|'Media'|'Baja';
export interface Course{id:string;name:string;teacher:string;progress:number;color:string;favorite:boolean;description:string;units:string[];grade:number|null;passingGrade?:number|null}
export interface Task{id:string;title:string;courseId:string;due:string;priority:Priority;status:Status;progress:number}
export interface EventItem{id:string;title:string;date:string;time:string;type:'Clase'|'Examen'|'Tarea'|'Estudio';courseId?:string;taskId?:string}
export interface Resource{id:string;title:string;courseId:string;type:'PDF'|'Video'|'Enlace'|'Nota';favorite:boolean;url?:string;size?:string;content?:string}
export interface Grade { id: string; courseId: string; title: string; score: number; weight: number; assessedOn: string }
export interface StudySession { id: string; date: string; minutes: number }
export interface Reminder { id: string; taskId: string; remindAt: string; dismissedAt?: string }
export interface Thread { id: string; title: string; createdAt: string }
export interface Message { id: string; threadId: string; role: 'user' | 'assistant'; content: string; createdAt: string; agentExecution?: AgentExecution }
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
  threads: Thread[];
  messages: Message[];
  studyHours: number;
  weekly: number[];
  gradeHistory: { label: string; value: number }[];
}
