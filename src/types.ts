export type Status='Pendiente'|'En progreso'|'Completada';export type Priority='Alta'|'Media'|'Baja';
export interface Course{id:string;name:string;teacher:string;progress:number;color:string;favorite:boolean;description:string;units:string[];grade:number}
export interface Task{id:string;title:string;courseId:string;due:string;priority:Priority;status:Status;progress:number}
export interface EventItem{id:string;title:string;date:string;time:string;type:'Clase'|'Examen'|'Tarea'|'Estudio';courseId?:string;taskId?:string}
export interface Resource{id:string;title:string;courseId:string;type:'PDF'|'Video'|'Enlace'|'Nota';favorite:boolean;url?:string;size?:string}
export interface AppData{profile:{name:string;email:string;semester:string;notifications:boolean;theme:'dark'|'light'};courses:Course[];tasks:Task[];events:EventItem[];resources:Resource[];studyHours:number;weekly:number[];gradeHistory:{label:string;value:number}[]}
