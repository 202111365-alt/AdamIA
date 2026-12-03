const shortDate = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });

export function dateKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function asDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

export function formatDate(value: string) {
  return shortDate.format(asDate(value)).replace('.', '');
}

export function formatLongDate(date: Date) {
  return longDate.format(date);
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
