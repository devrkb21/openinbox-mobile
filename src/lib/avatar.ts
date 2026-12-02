// The round picture next to a conversation: the sender's initials on a color that stays the same
// for an address, so a regular sender is recognizable at a glance.
import type { Address } from '@/api/types';

// Twelve clearly different hues, each dark enough for white initials in light and dark mode.
export const AVATAR_COLORS = [
  '#e11d48', // rose
  '#ea580c', // orange
  '#b45309', // amber
  '#16a34a', // green
  '#0d9488', // teal
  '#0284c7', // sky
  '#2563eb', // blue
  '#4f46e5', // indigo
  '#7c3aed', // violet
  '#c026d3', // fuchsia
  '#db2777', // pink
  '#475569', // slate
] as const;

// One or two letters: "Ann Smith" → "AS", "ann.smith@x.test" → "AS", "bob@x.test" → "B".
export function initials(a: Address | null | undefined): string {
  if (!a) return '?';
  // "Ann (via Slack)" is Ann.
  const name = (a.name ?? '').replace(/\(.*?\)|\[.*?\]/g, ' ').trim();
  const words = name ? name.split(/\s+/) : (a.address ?? '').split('@')[0].split(/[._+-]+/);
  const letters = words.map(firstLetter).filter(Boolean);
  if (!letters.length) return '?';
  const picked = letters.length > 1 ? letters[0] + letters[letters.length - 1] : letters[0];
  return picked.toUpperCase();
}

// The first letter or digit of a word, skipping quotes and other punctuation. Anything outside
// ASCII and Latin-1 punctuation counts as a letter, so names in any script get one.
function firstLetter(word: string): string {
  for (const ch of word) {
    if (/[A-Za-z0-9]/.test(ch) || ch.charCodeAt(0) > 0xbf) return ch;
  }
  return '';
}

// The same address always gets the same color, whatever its case.
export function avatarColor(address: string | null | undefined): string {
  const key = (address ?? '').trim().toLowerCase();
  // FNV-1a: tiny, and spreads similar addresses over the colors.
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return AVATAR_COLORS[(hash >>> 0) % AVATAR_COLORS.length];
}

// The avatar for a conversation: its latest sender, who comes last in the participants.
export function threadAvatar(participants: Address[]): { initials: string; color: string } {
  const sender = participants[participants.length - 1];
  return { initials: initials(sender), color: avatarColor(sender?.address) };
}
