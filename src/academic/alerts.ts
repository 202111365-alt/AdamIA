import { useEffect, useState } from 'react';
import type { AppData } from '../types';

export function useAcademicAlerts(data: AppData) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const active = data.tasks.filter(task => task.status !== 'Completada');
  const reminders = data.reminders.flatMap(reminder => {
    const task = active.find(item => item.id === reminder.taskId);
    return task && !reminder.dismissedAt && new Date(reminder.remindAt).getTime() <= now ? [{ reminder, task }] : [];
  });
  const deliveries = active.filter(task => {
    const deadline = new Date(task.due + 'T23:59:59').getTime();
    return deadline <= now + 48 * 60 * 60_000 && !reminders.some(item => item.task.id === task.id);
  }).slice(0, 5);
  const upcoming = data.events.filter(event => {
    if (!event.academicPost) return false;
    const when = Date.parse(`${event.date}T${event.time}:00-05:00`);
    return when >= now && when <= now + 48 * 60 * 60_000;
  }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 5);
  const announcements = (data.classPosts ?? []).filter(post => post.kind === 'announcement'
    && Date.parse(post.created_at) >= now - 7 * 86400_000).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  return { reminders, deliveries, upcoming, announcements };
}
