import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { ArrowUpRight, Box, Layers2, RotateCcw, RotateCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal, ProgressBar } from './components';
import type { Course } from './types';

const CourseScene = lazy(() => import('./course-scene'));

export interface CourseNode {
  course: Course;
  x: number;
  z: number;
}

function courseNodes(courses: Course[]): CourseNode[] {
  return courses.map((course, index) => {
    const turn = index / courses.length * Math.PI * 2 - Math.PI * .64;
    const remaining = 1 - Math.max(0, Math.min(100, course.progress)) / 100;
    const distance = 1.45 + 2.4 * remaining;
    return { course, x: Math.cos(turn) * distance, z: Math.sin(turn) * distance };
  });
}

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFailure();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function CourseMap({ courses, onClose }: { courses: Course[]; onClose: () => void }) {
  const nodes = courseNodes(courses);
  const [selected, setSelected] = useState(courses[0]?.id);
  const [is3D, setIs3D] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [failed, setFailed] = useState(false);
  const course = courses.find(item => item.id === selected) || courses[0];

  function unavailable() {
    setIs3D(false);
    setFailed(true);
  }

  function toggleScene() {
    if (is3D) {
      setIs3D(false);
      return;
    }
    if (typeof WebGL2RenderingContext === 'undefined') {
      unavailable();
      return;
    }
    setIs3D(true);
  }

  return <Modal title="Mapa de cursos" className="course-map-dialog" onClose={onClose}>
    <p>Cuanto más cerca del centro, mayor es el avance. Selecciona un curso para ver su detalle.</p>
    <div className="map-layout">
      <div className="map-viewport">
        {!is3D && <CoursePlot nodes={nodes} selected={course?.id} onSelect={setSelected}/>}
        {is3D && <SceneBoundary onFailure={unavailable}>
          <Suspense fallback={<div className="map-loading" role="status">Cargando vista 3D…</div>}>
            <CourseScene nodes={nodes} selected={course?.id} rotation={rotation} onSelect={setSelected} onFailure={unavailable}/>
          </Suspense>
        </SceneBoundary>}
        <div className="map-actions">
          <span className="map-mode">{is3D ? 'Vista 3D' : 'Vista 2D'}</span>
          {is3D && <div className="map-rotation" role="group" aria-label="Girar el mapa">
            <button type="button" className="icon-button" aria-label="Girar a la izquierda" onClick={() => setRotation(value => value - Math.PI / 6)}><RotateCcw size={17}/></button>
            <button type="button" className="icon-button" aria-label="Girar a la derecha" onClick={() => setRotation(value => value + Math.PI / 6)}><RotateCw size={17}/></button>
          </div>}
          <button type="button" className="button secondary map-toggle" aria-pressed={is3D} disabled={failed} onClick={toggleScene}>
            {is3D ? <Layers2 size={16} aria-hidden="true"/> : <Box size={16} aria-hidden="true"/>}
            {is3D ? 'Volver a 2D' : 'Activar 3D'}
          </button>
        </div>
      </div>
      <div className="map-sidebar">
        <div className="map-course-list" role="group" aria-label="Cursos del mapa">
          {nodes.map(({ course: item }) => <button type="button" key={item.id} aria-pressed={item.id === course?.id} onClick={() => setSelected(item.id)}>
            <i style={{ backgroundColor: item.color }} aria-hidden="true"/>
            <span>{item.name}</span><strong>{item.progress}%</strong>
          </button>)}
        </div>
        {course && <div className="map-selection">
          <ProgressBar value={course.progress} label={`Avance de ${course.name}`}/>
          <Link className="text-link" to={`/cursos/${course.id}`} onClick={onClose}>Abrir curso <ArrowUpRight size={15}/></Link>
        </div>}
      </div>
    </div>
    {failed && <p role="status" className="map-status">La vista 3D no está disponible en este dispositivo. Puedes explorar todos los cursos en 2D.</p>}
  </Modal>;
}

function CoursePlot({ nodes, selected, onSelect }: {
  nodes: CourseNode[];
  selected?: string;
  onSelect: (course: string) => void;
}) {
  const center = 172;
  const scale = 31;
  return <svg className="map-plot" viewBox="0 0 344 284" aria-hidden="true">
    <g fill="none" className="map-grid">
      <path d="M38 142h268M172 15v254" strokeDasharray="3 5"/>
      {[1.45, 2.25, 3.05, 3.85].map(radius => <circle cx={center} cy="142" r={radius * scale} key={radius}/>)}
    </g>
    <g className="map-center"><circle cx={center} cy="142" r="18"/><circle cx={center} cy="142" r="6"/></g>
    {nodes.map(({ course, x, z }) => <g className="map-node" data-selected={course.id === selected} key={course.id}
      transform={`translate(${center + x * scale} ${142 + z * scale})`} onClick={() => onSelect(course.id)}>
      <circle r="18" fill="transparent"/>
      <circle className="map-node-ring" r="11" fill="none"/>
      <circle r="6" fill={course.color}/>
      <text x={x > 0 ? 15 : -15} textAnchor={x > 0 ? 'start' : 'end'} y="4">{course.progress}%</text>
    </g>)}
  </svg>;
}
