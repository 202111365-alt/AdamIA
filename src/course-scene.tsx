import { useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import type { CourseNode } from './course-map';

interface Props {
  nodes: CourseNode[];
  selected?: string;
  rotation: number;
  onSelect: (course: string) => void;
  onFailure: () => void;
}

function ContextEvents({ onFailure }: Pick<Props, 'onFailure'>) {
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => {
    canvas.addEventListener('webglcontextlost', onFailure);
    return () => canvas.removeEventListener('webglcontextlost', onFailure);
  }, [canvas, onFailure]);
  return null;
}

export default function CourseScene({ nodes, selected, rotation, onSelect, onFailure }: Props) {
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent-text').trim();
  const ring = css.getPropertyValue('--subtle').trim();

  return <div className="map-canvas" aria-hidden="true">
    <Canvas frameloop="demand" dpr={1} camera={{ position: [0, 6.7, 6.9], fov: 49 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      fallback="Vista 3D no disponible.">
      <ContextEvents onFailure={onFailure}/>
      <group rotation={[0, rotation, 0]}>
        {[1.45, 2.25, 3.05, 3.85].map(radius => <mesh rotation={[-Math.PI / 2, 0, 0]} key={radius}>
          <ringGeometry args={[radius - .012, radius, 64]}/>
          <meshBasicMaterial color={ring} transparent opacity={.45}/>
        </mesh>)}
        <mesh position={[0, .3, 0]}>
          <icosahedronGeometry args={[.55, 1]}/>
          <meshBasicMaterial color={accent} wireframe/>
        </mesh>
        {nodes.map(({ course, x, z }) => <group key={course.id} position={[x, .22, z]} onClick={event => { event.stopPropagation(); onSelect(course.id); }}>
          <mesh>
            <sphereGeometry args={[.22, 16, 12]}/>
            <meshBasicMaterial color={course.color}/>
          </mesh>
          {course.id === selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.2, 0]}>
            <ringGeometry args={[.37, .4, 32]}/>
            <meshBasicMaterial color={accent}/>
          </mesh>}
        </group>)}
      </group>
    </Canvas>
  </div>;
}
