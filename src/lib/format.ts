// Display helpers.
import type { Address } from '@/api/types';

export function addressLabel(a: Address | null | undefined): string {
  if (!a) return '';
  return a.name?.trim() || a.address;
}

// "Ann, Bob +2" for a thread's participants.
export function participantsLabel(list: Address[], max = 2): string {
  const names = list.map(addressLabel).filter(Boolean);
  if (!names.length) return '(nobody)';
  const shown = names.slice(-max).join(', ');
  return names.length > max ? `${shown} +${names.length - max}` : shown;
}

// Today: "14:05". This year: "21 Nov". Earlier: "21/11/2025".
export function shortDate(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${months[d.getMonth()]}`;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function fullDate(ms: number): string {
  return new Date(ms).toLocaleString();
}

// "ann@example.net, Bob <bob@example.org>" → addresses for the API.
export function parseRecipients(input: string): Address[] {
  return input
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(.*?)\s*<([^>]+)>$/.exec(part);
      return m ? { name: m[1].replace(/^"|"$/g, '').trim(), address: m[2].trim() } : { name: '', address: part };
    });
}

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

// Good enough for an Idempotency-Key: unique per send, not a secret.
export function randomKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
}

export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject : `Re: ${subject}`;
}

// The quoted original under a reply, in plain text.
export function quote(text: string, from: Address, sentAt: number): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => `> ${l}`);
  return `\n\nOn ${fullDate(sentAt)}, ${addressLabel(from)} <${from.address}> wrote:\n${lines.join('\n')}`;
}
