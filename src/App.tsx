import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components';

const Dashboard = lazy(() => import('./dashboard').then(module => ({ default: module.Dashboard })));
const Calendar = lazy(() => import('./calendar').then(module => ({ default: module.Calendar })));
const Assistant = lazy(() => import('./assistant'));
const Courses = lazy(() => import('./pages').then(module => ({ default: module.Courses })));
const CourseDetail = lazy(() => import('./pages').then(module => ({ default: module.CourseDetail })));
const Tasks = lazy(() => import('./pages').then(module => ({ default: module.Tasks })));
const Resources = lazy(() => import('./pages').then(module => ({ default: module.Resources })));
const Settings = lazy(() => import('./pages').then(module => ({ default: module.Settings })));
const Progress = lazy(() => import('./progress'));
const Grades = lazy(() => import('./academic/grades'));

export default function App() {
  return <Routes>
    <Route element={<Suspense fallback={<p className="page" role="status">Cargando espacio académico…</p>}><Layout/></Suspense>}>
      <Route path="/dashboard" element={<Dashboard/>}/>
      <Route path="/asistente" element={<Assistant/>}/>
      <Route path="/cursos" element={<Courses/>}/>
      <Route path="/cursos/:id" element={<CourseDetail/>}/>
      <Route path="/tareas" element={<Tasks/>}/>
      <Route path="/calendario" element={<Calendar/>}/>
      <Route path="/recursos" element={<Resources/>}/>
      <Route path="/progreso" element={<Suspense fallback={<p role="status">Cargando progreso…</p>}><Progress/></Suspense>}/>
      <Route path="/notas" element={<Suspense fallback={<p role="status">Cargando calificaciones…</p>}><Grades/></Suspense>}/>
      <Route path="/configuracion" element={<Settings/>}/>
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
  </Routes>;
}
