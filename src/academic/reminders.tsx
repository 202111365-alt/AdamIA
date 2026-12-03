import { useState } from 'react';
import { dateKey } from '../dates';
import { Modal } from '../components';
import { useData } from '../store';
import type { Task } from '../types';

function dateTimeLocal(date: Date) {
  return dateKey(date) + 'T' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}

export function ReminderEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const { data, saveReminder, dismissReminder, pending } = useData();
  const reminder = data.reminders.find(item => item.taskId === task.id && !item.dismissedAt);
  const [scheduled, setScheduled] = useState(() => dateTimeLocal(reminder ? new Date(reminder.remindAt) : new Date(Date.now() + 60 * 60_000)));
  const [error, setError] = useState('');
  return <Modal title="Recordatorio de tarea" onClose={onClose}>
    <p>{task.title}. Verás el aviso en AdamIA cuando llegue la hora indicada.</p>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      const date = new Date(scheduled);
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) { setError('Elige una fecha y hora futuras.'); return; }
      setError('');
      if (await saveReminder({ taskId: task.id, remindAt: date.toISOString() })) onClose();
    }}>
      <label>Fecha y hora local<input type="datetime-local" required value={scheduled} onChange={event => setScheduled(event.target.value)}/></label>
      {error && <p role="alert" className="notice">{error}</p>}
      <div className="actions"><button className="button" disabled={pending}>Guardar recordatorio</button>
        {reminder && <button type="button" className="button secondary" disabled={pending} onClick={async () => { if (await dismissReminder(reminder.id)) onClose(); }}>Quitar recordatorio</button>}</div>
    </form>
  </Modal>;
}
