// Times to snooze a conversation until, or to send a message at: "Tomorrow morning", "Next week".
export interface Later {
  label: string;
  // Shown under the label: "Tue 08:00".
  detail: string;
  at: number;
}

const at = (d: Date, hours: number) => {
  const x = new Date(d);
  x.setHours(hours, 0, 0, 0);
  return x;
};
const addDays = (d: Date, days: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
};
const detail = (d: Date) => `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function laterOptions(now = new Date()): Later[] {
  const out: Later[] = [];
  // Later today: in 3 hours, on the hour, while that is still before 21:00.
  const later = new Date(now);
  later.setHours(now.getHours() + 3, 0, 0, 0);
  if (later.getDate() === now.getDate() && later.getHours() < 21) out.push({ label: 'Later today', detail: detail(later), at: later.getTime() });
  const tomorrow = at(addDays(now, 1), 8);
  out.push({ label: 'Tomorrow morning', detail: detail(tomorrow), at: tomorrow.getTime() });
  // Saturday morning, unless it's already the weekend.
  const day = now.getDay();
  if (day >= 1 && day <= 4) {
    const saturday = at(addDays(now, 6 - day), 9);
    out.push({ label: 'This weekend', detail: detail(saturday), at: saturday.getTime() });
  }
  const monday = at(addDays(now, ((8 - day) % 7) || 7), 8);
  out.push({ label: 'Next week', detail: detail(monday), at: monday.getTime() });
  return out;
}
