// What the compose screen starts with (a new message, a reply, a reply to all, a forward), and
// the checks on what gets attached. Kept apart from the screen so it can be tested.
import { ATTACHMENT_LIMITS, type Address, type Attachment, type Message } from '@/api/types';
import { fileSize } from './base64';
import { fullDate, isEmail, parseRecipients, quote, replySubject } from './format';

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';

// A file going out with the message. Its bytes are read only when sending, from `source`.
export interface PendingFile {
  key: string;
  filename: string;
  contentType: string;
  size: number;
  source: { kind: 'uri'; uri: string } | { kind: 'blob'; blob: Blob } | { kind: 'attachment'; id: number };
}

// The part of a message the person writes; compared with the start to know if anything would be lost.
export interface DraftState {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  attachments: PendingFile[];
}

export interface Draft extends DraftState {
  mode: ComposeMode;
  from: string;
  // The message answered, so the reply joins its conversation. Not set for a forward.
  inReplyTo?: number;
  // Why some of a forwarded message's files are missing, or ''.
  notice: string;
}

export const TITLES: Record<ComposeMode, string> = { new: 'New message', reply: 'Reply', replyAll: 'Reply all', forward: 'Forward' };

// The screen's params: /compose?mode=reply|replyAll|forward&messageId=…, or the older ?replyTo=….
export function composeRequest(p: { mode?: string; messageId?: string; replyTo?: string }): { mode: ComposeMode; messageId?: number } {
  const mode = p.mode === 'reply' || p.mode === 'replyAll' || p.mode === 'forward' ? p.mode : p.replyTo && !p.mode ? 'reply' : 'new';
  const id = Number(mode === 'new' ? NaN : (p.messageId ?? p.replyTo));
  if (mode === 'new' || !Number.isInteger(id) || id <= 0) return { mode: 'new' };
  return { mode, messageId: id };
}

const lower = (s: string) => s.trim().toLowerCase();

// "Ann <ann@example.net>" in a To or Cc field. Just the address when the name has a character
// that parseRecipients would split on.
export function recipientText(list: Address[]): string {
  return list.map((a) => (a.name?.trim() && !/[,;<>"\n]/.test(a.name) ? `${a.name.trim()} <${a.address}>` : a.address)).join(', ');
}

// A To, Cc or Bcc field while it is filled in: the finished recipients, shown as chips, and what
// is still being typed after them.
export interface RecipientValue {
  chips: Address[];
  text: string;
}

// One piece of a field, between commas, as recipients. Usually one; several when addresses were
// pasted with only spaces between them.
function pieces(part: string): Address[] {
  const s = part.trim();
  if (!s) return [];
  const words = s.split(/\s+/);
  if (words.length > 1 && words.every(isEmail)) return words.map((address) => ({ name: '', address }));
  return parseRecipients(s);
}

// Adds recipients to a field's chips, once each.
function addChips(chips: Address[], added: Address[]): Address[] {
  const seen = new Set(chips.map((a) => lower(a.address)));
  const fresh = added.filter((a) => {
    const key = lower(a.address);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return fresh.length ? [...chips, ...fresh] : chips;
}

// A draft's "Ann <ann@example.net>, bob@example.net" as chips.
export function recipientsFrom(text: string): RecipientValue {
  return { chips: addChips([], parseRecipients(text)), text: '' };
}

// The field after its input changed to `text`. A comma, semicolon or new line finishes what is
// before it, and so does a space after a whole address. A space inside a name doesn't.
export function typeRecipients(value: RecipientValue, text: string): RecipientValue {
  const parts = text.split(/[,;\n]/);
  const rest = parts.pop() ?? '';
  const chips = addChips(value.chips, parts.flatMap(pieces));
  const last = pieces(rest);
  if (/\s$/.test(rest) && last.length && last.every((a) => isEmail(a.address))) return { chips: addChips(chips, last), text: '' };
  return { chips, text: rest.trimStart() };
}

// Enter, or leaving the field: what was typed becomes a chip, right or wrong.
export function commitRecipients(value: RecipientValue): RecipientValue {
  if (!value.text.trim()) return value.text ? { chips: value.chips, text: '' } : value;
  return { chips: addChips(value.chips, value.text.split(/[,;\n]/).flatMap(pieces)), text: '' };
}

export function removeRecipient(value: RecipientValue, index: number): RecipientValue {
  return { chips: value.chips.filter((_, i) => i !== index), text: value.text };
}

// Backspace in an empty input takes the last chip off.
export function removeLastRecipient(value: RecipientValue): RecipientValue {
  return value.text || !value.chips.length ? value : removeRecipient(value, value.chips.length - 1);
}

// Puts a chip back in the input to be corrected. What was being typed is finished first.
export function editRecipient(value: RecipientValue, index: number): RecipientValue {
  const chip = value.chips[index];
  if (!chip) return value;
  const done = commitRecipients(removeRecipient(value, index));
  return { chips: done.chips, text: recipientText([chip]) };
}

// The field as one line of text: what a draft starts from, and what parseRecipients reads.
export function recipientString(value: RecipientValue): string {
  return [recipientText(value.chips), value.text.trim()].filter(Boolean).join(', ');
}

// Who the field sends to, typed text included.
export function recipientList(value: RecipientValue): Address[] {
  return parseRecipients(recipientString(value));
}

// What a chip shows: the name, or the address when there is none.
export function recipientLabel(a: Address): string {
  return a.name?.trim() || a.address;
}

// Drops addresses already seen, and those in `skip`, ignoring case.
function distinct(list: Address[], skip: Set<string>): Address[] {
  const seen = new Set(skip);
  return list.filter((a) => {
    const key = lower(a.address);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The address to answer from: the one mail you sent went out from, or the one a message came to.
// Always one you can send from, spelled as the mailbox spells it.
function fromFor(m: Message, senders: string[]): string {
  const find = (address: string) => senders.find((s) => lower(s) === lower(address));
  const candidates = m.direction === 'out' ? [m.from] : [...m.to, ...m.cc, ...(m.bcc ?? [])];
  for (const a of candidates) {
    const s = find(a.address);
    if (s) return s;
  }
  return senders[0] ?? '';
}

export function forwardSubject(subject: string): string {
  return /^\s*(fwd?|fw):/i.test(subject) ? subject : `Fwd: ${subject}`;
}

const headerAddress = (a: Address) => (a.name?.trim() ? `${a.name.trim()} <${a.address}>` : a.address);

// The original under a forward, after a header block like the one other mail apps write.
export function forwardBody(m: Message): string {
  const header = ['---------- Forwarded message ---------', `From: ${headerAddress(m.from)}`, `Date: ${fullDate(m.sentAt)}`, `Subject: ${m.subject}`, `To: ${m.to.map(headerAddress).join(', ')}`];
  if (m.cc.length) header.push(`Cc: ${m.cc.map(headerAddress).join(', ')}`);
  return `\n\n${header.join('\n')}\n\n${m.text.replace(/\r\n/g, '\n')}`;
}

// `senders`: every address of every mailbox you can send from.
export function draftFor(mode: ComposeMode, m: Message | undefined, senders: string[]): Draft {
  const empty = { to: '', cc: '', bcc: '', subject: '', body: '', attachments: [], notice: '' };
  if (!m || mode === 'new') return { ...empty, mode: 'new', from: senders[0] ?? '' };
  const from = fromFor(m, senders);
  if (mode === 'forward') {
    const files = m.attachments.filter((a) => !a.inline);
    const kept = files.filter((a) => a.stored);
    const fitted = fitAttachments([], kept.map(attachmentFile));
    const missing = files.length - kept.length;
    const lost = missing ? `${missing === 1 ? "1 attachment isn't" : `${missing} attachments aren't`} kept on the server, so ${missing === 1 ? 'it' : 'they'} can't be forwarded.` : '';
    return { ...empty, mode, from, subject: forwardSubject(m.subject), body: forwardBody(m), attachments: fitted.files, notice: [lost, fitted.problem].filter(Boolean).join(' ') };
  }
  // A reply goes to the sender (or Reply-To); to whoever you wrote to, for mail you sent.
  const sender = m.direction === 'out' ? m.to.slice(0, 1) : [m.replyTo ?? m.from];
  let to = sender;
  let cc: Address[] = [];
  if (mode === 'replyAll') {
    const mine = new Set(senders.map(lower));
    if (m.direction === 'out') {
      const others = distinct(m.to, mine);
      to = others.length ? others : sender;
    }
    cc = distinct([...m.to, ...m.cc], new Set([...mine, ...to.map((a) => lower(a.address))]));
  }
  return { ...empty, mode, from, to: recipientText(to), cc: recipientText(cc), subject: replySubject(m.subject), body: quote(m.text, m.from, m.sentAt), inReplyTo: m.id };
}

export function attachmentFile(a: Attachment): PendingFile {
  return { key: `attachment-${a.id}`, filename: a.filename || 'attachment', contentType: a.contentType || 'application/octet-stream', size: a.size, source: { kind: 'attachment', id: a.id } };
}

// "a.pdf", "a.pdf and b.pdf", "a.pdf, b.pdf and 3 more".
function names(list: string[]): string {
  if (list.length === 1) return list[0];
  if (list.length <= 3) return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`;
}

// Adds files to those already attached while they fit the server's limits, and says why any didn't.
export function fitAttachments(current: PendingFile[], added: PendingFile[], limits = ATTACHMENT_LIMITS): { files: PendingFile[]; problem: string } {
  const files = [...current];
  let total = current.reduce((sum, f) => sum + f.size, 0);
  const tooBig: string[] = [];
  const noRoom: string[] = [];
  let tooMany = 0;
  for (const f of added) {
    if (f.size > limits.each) tooBig.push(f.filename);
    else if (files.length >= limits.count) tooMany++;
    else if (total + f.size > limits.total) noRoom.push(f.filename);
    else {
      files.push(f);
      total += f.size;
    }
  }
  const problems: string[] = [];
  if (tooBig.length) problems.push(`${names(tooBig)} ${tooBig.length === 1 ? 'is' : 'are'} over ${fileSize(limits.each)}, the most for one file.`);
  if (tooMany) problems.push(`A message can have ${limits.count} attachments at most, so ${tooMany === 1 ? '1 file was' : `${tooMany} files were`} left out.`);
  if (noRoom.length) problems.push(`Attachments can be ${fileSize(limits.total)} together at most, so ${names(noRoom)} ${noRoom.length === 1 ? 'was' : 'were'} left out.`);
  return { files, problem: problems.join(' ') };
}

// "1 attachment · 340 KB", "3 attachments · 4.2 MB". Only the count while no size is known.
export function attachmentSummary(files: PendingFile[]): string {
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const count = `${files.length} ${files.length === 1 ? 'attachment' : 'attachments'}`;
  return total > 0 ? `${count} · ${fileSize(total)}` : count;
}

// Which picture stands for a file in the attachments row.
export type FileLook = 'image' | 'video' | 'audio' | 'pdf' | 'sheet' | 'archive' | 'text' | 'file';

const LOOKS: Record<string, FileLook> = {
  pdf: 'pdf',
  csv: 'sheet',
  tsv: 'sheet',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  numbers: 'sheet',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  txt: 'text',
  md: 'text',
  rtf: 'text',
  doc: 'text',
  docx: 'text',
  odt: 'text',
  pages: 'text',
};

// From the content type when it says enough, else from the name's extension.
export function fileLook(filename: string, contentType: string): FileLook {
  const type = contentType.split(';')[0].trim().toLowerCase();
  const major = type.split('/')[0];
  if (major === 'image' || major === 'video' || major === 'audio') return major;
  const ext = /\.(\w+)$/.exec(filename.trim())?.[1].toLowerCase() ?? '';
  if (LOOKS[ext]) return LOOKS[ext];
  if (type === 'application/pdf') return 'pdf';
  if (/spreadsheet|excel|csv/.test(type)) return 'sheet';
  if (/zip|compressed|tar\b/.test(type)) return 'archive';
  if (major === 'text' || /word|document/.test(type)) return 'text';
  return 'file';
}

// Whether leaving now would throw away something the person wrote or attached.
export function hasChanges(start: DraftState, now: DraftState): boolean {
  const changed = (a: string, b: string) => a.trim() !== b.trim();
  const keys = (list: PendingFile[]) => list.map((f) => f.key).join('\n');
  return (
    changed(start.to, now.to) ||
    changed(start.cc, now.cc) ||
    changed(start.bcc, now.bcc) ||
    changed(start.subject, now.subject) ||
    changed(start.body, now.body) ||
    keys(start.attachments) !== keys(now.attachments)
  );
}

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
};

// A picked file's name and type, from what the picker knows. Photos often come without a name,
// and iOS hands over a JPEG copy of a HEIC photo under the HEIC name.
export function describeFile(p: { name?: string | null; uri: string; mimeType?: string | null }): { filename: string; contentType: string } {
  let last = p.uri.split(/[?#]/)[0].split('/').pop() ?? '';
  try {
    last = decodeURIComponent(last);
  } catch {
    // keep it encoded
  }
  let filename = p.name?.trim() || (/^[^:]+\.\w+$/.test(last) ? last : '');
  const ext = /\.(\w+)$/.exec(filename)?.[1].toLowerCase() ?? '';
  const contentType = p.mimeType && p.mimeType.includes('/') ? p.mimeType : (TYPES[ext] ?? 'application/octet-stream');
  if (!filename) filename = contentType.startsWith('image/') ? 'photo' : contentType.startsWith('video/') ? 'video' : 'file';
  if (contentType === 'image/jpeg' && (ext === 'heic' || ext === 'heif')) return { filename: filename.replace(/\.\w+$/, '.jpg'), contentType };
  const known = Object.keys(TYPES).find((k) => TYPES[k] === contentType);
  return { filename: !ext && known ? `${filename}.${known}` : filename, contentType };
}
