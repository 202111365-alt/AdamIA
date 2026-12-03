import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Calendar } from './calendar';
import { Layout } from './components';
import { Dashboard } from './dashboard';
import { Assistant, CourseDetail, Courses, Resources, Settings, Tasks } from './pages';

const Progress = lazy(() => import('./progress'));
const Grades = lazy(() => import('./academic/grades'));

export default function App() {
  return <Routes>
    <Route element={<Layout/>}>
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
