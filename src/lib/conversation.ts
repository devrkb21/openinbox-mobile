// Helpers for the conversation screen: who a reply goes to, and how people and dates are shown.
import type { Address, Mailbox, Message } from '@/api/types';

// "Ann <ann@example.net>", or the address alone when there's no name.
export function fullAddress(a: Address): string {
  const name = a.name?.trim();
  return name && name !== a.address ? `${name} <${a.address}>` : a.address;
}

// The addresses that are the reader's own: the mailbox's address and aliases, and the account's.
export function ownAddresses(mailbox: Mailbox | undefined, accountEmail?: string): string[] {
  const list = [mailbox?.address, ...(mailbox?.addresses ?? []), accountEmail];
  return [...new Set(list.filter((a): a is string => !!a).map((a) => a.toLowerCase()))];
}

// The people a Reply all would write to, without the reader. Received mail: the sender (or their
// Reply-To) and everyone it went to. Sent mail: the people it went to.
export function replyAllRecipients(m: Message, own: string[]): Address[] {
  const mine = new Set(own.map((a) => a.toLowerCase()));
  if (m.direction === 'out') mine.add(m.from.address.toLowerCase());
  const candidates = m.direction === 'out' ? [...m.to, ...m.cc] : [m.replyTo ?? m.from, ...m.to, ...m.cc];
  const seen = new Set<string>();
  return candidates.filter((a) => {
    const key = a.address.toLowerCase();
    if (!key || mine.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Reply all only means something when there's more than one other person.
export function canReplyAll(m: Message, own: string[]): boolean {
  return replyAllRecipients(m, own).length > 1;
}

const pad = (n: number) => String(n).padStart(2, '0');

// When a snooze ends: "Tue 08:00" within the week, "2 Dec 08:00" after.
export function untilLabel(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (ms - now.getTime() < 6 * 24 * 60 * 60 * 1000) return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })} ${time}`;
}

// The full date in a message's details: "Tuesday, 18 November 2026 at 09:30", in the phone's language.
export function longDate(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
