import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

export function DepthSurface({ children, className = '', tilted = false }: {
  children: ReactNode;
  className?: string;
  tilted?: boolean;
}) {
  const frame = useRef(0);
  const point = useRef({ x: 0, y: 0 });
  const active = useRef(false);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function enter(event: PointerEvent<HTMLElement>) {
    active.current = event.pointerType === 'mouse' &&
      matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
    move(event);
  }

  function move(event: PointerEvent<HTMLElement>) {
    if (!active.current) return;
    point.current = { x: event.clientX, y: event.clientY };
    if (frame.current) return;
    const surface = event.currentTarget;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const { left, top, width, height } = surface.getBoundingClientRect();
      if (!width || !height) return;
      const x = Math.min(1, Math.max(0, (point.current.x - left) / width));
      const y = Math.min(1, Math.max(0, (point.current.y - top) / height));
      surface.style.setProperty('--spot-x', `${x * 100}%`);
      surface.style.setProperty('--spot-y', `${y * 100}%`);
      if (tilted) {
        surface.style.setProperty('--tilt-x', `${(y - .5) * -12}deg`);
        surface.style.setProperty('--tilt-y', `${(x - .5) * 16}deg`);
        surface.style.setProperty('--shift-x', `${(x - .5) * 20}px`);
        surface.style.setProperty('--shift-y', `${(y - .5) * 14}px`);
      }
      surface.dataset.pointer = 'inside';
    });
  }

  function leave(event: PointerEvent<HTMLElement>) {
    active.current = false;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    delete event.currentTarget.dataset.pointer;
  }

  return <section className={`depth-surface ${className}`} onPointerEnter={enter} onPointerMove={move} onPointerLeave={leave} onPointerCancel={leave}>
    {children}
  </section>;
}
