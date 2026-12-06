import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, GraduationCap, type LucideIcon } from 'lucide-react';

type CampusAction = { to: string; label: string; icon: LucideIcon };

export function CampusPanel({ title, children, actions }: {
  title: string;
  children: ReactNode;
  actions: CampusAction[];
}) {
  return <section className="campus-panel">
    <div className="campus-panel-copy">
      <span className="campus-panel-mark"><GraduationCap size={23} aria-hidden="true"/></span>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
    <div className="campus-panel-links">{actions.map(({ to, label, icon: Icon }) => (
      <Link to={to} key={to}><Icon size={16} aria-hidden="true"/><span>{label}</span><ArrowUpRight size={14} aria-hidden="true"/></Link>
    ))}</div>
  </section>;
}
