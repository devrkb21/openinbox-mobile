// Helpers for showing and saving a message's attachments.
import { ApiError } from '@/api/client';

const EXTENSION = /\.([a-z0-9]{1,8})$/i;

// Whether a name ends in an extension: "report.pdf" does, "README" doesn't.
export function hasExtension(name: string): boolean {
  return EXTENSION.test(name.trim());
}

// A short type label for the badge in front of a file: "PDF", "JPG", "ZIP". From the name when it
// has a short extension, else from the content type.
export function fileKind(filename: string, contentType: string): string {
  const ext = EXTENSION.exec(filename.trim())?.[1];
  if (ext && ext.length <= 4) return ext.toUpperCase();
  const [major, minor = ''] = contentType.split(';')[0].trim().toLowerCase().split('/');
  if (/^[a-z0-9]{1,4}$/.test(minor)) return minor.toUpperCase();
  const byMajor: Record<string, string> = { image: 'IMG', video: 'VID', audio: 'AUD', text: 'TXT' };
  return byMajor[major] ?? 'FILE';
}

// What a file is, for the color and icon of its tile.
export type FileCategory = 'pdf' | 'image' | 'sheet' | 'doc' | 'slides' | 'archive' | 'audio' | 'video' | 'other';

const BY_EXTENSION: Record<Exclude<FileCategory, 'other'>, string[]> = {
  pdf: ['pdf'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'svg', 'bmp', 'tif', 'tiff', 'avif'],
  sheet: ['xls', 'xlsx', 'xlsm', 'csv', 'tsv', 'ods', 'numbers'],
  doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages'],
  slides: ['ppt', 'pptx', 'odp', 'key'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'],
  video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'],
};

// For a name without a known extension: the first pattern the content type matches.
const BY_TYPE: [FileCategory, RegExp][] = [
  ['pdf', /^application\/pdf$/],
  ['image', /^image\//],
  ['audio', /^audio\//],
  ['video', /^video\//],
  ['sheet', /spreadsheet|excel|^text\/csv$/],
  ['slides', /presentation|powerpoint/],
  ['doc', /msword|wordprocessing|opendocument\.text|rtf$|^text\/(plain|markdown)$/],
  ['archive', /zip|compressed|x-tar$|x-rar|x-bzip/],
];

// From the name's extension when it's a known one, else from the content type.
export function fileCategory(filename: string, contentType: string): FileCategory {
  const ext = EXTENSION.exec(filename.trim())?.[1].toLowerCase();
  if (ext) {
    for (const [category, list] of Object.entries(BY_EXTENSION) as [FileCategory, string[]][]) {
      if (list.includes(ext)) return category;
    }
  }
  const type = contentType.split(';')[0].trim().toLowerCase();
  return BY_TYPE.find(([, pattern]) => pattern.test(type))?.[0] ?? 'other';
}

// A file name in two parts, so a long one can be cut in the middle and keep its ending in view:
// "quarterly-report-final.pdf" is ["quarterly-report-fi", "nal.pdf"]. A short name stays whole.
// A space where the parts meet becomes a non-breaking one, or it would vanish at the join.
export function splitFilename(name: string): [string, string] {
  const chars = Array.from(name);
  const ext = EXTENSION.exec(name)?.[0] ?? '';
  const tail = Math.min(12, Array.from(ext).length + 3);
  if (chars.length <= tail + 12) return [name, ''];
  const nbsp = '\u00a0';
  return [chars.slice(0, -tail).join('').replace(/ $/, nbsp), chars.slice(-tail).join('').replace(/^ /, nbsp)];
}

// A name that is safe as a file name on the phone: no folders, no characters file systems refuse,
// not hidden, and not too long (the extension is kept).
export function safeFilename(name: string): string {
  const cleaned = Array.from(name, (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || '/\\:*?"<>|'.includes(c) ? '_' : c))
    .join('')
    .trim()
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return 'attachment';
  const chars = Array.from(cleaned);
  if (chars.length <= 120) return cleaned;
  const ext = EXTENSION.exec(cleaned)?.[0] ?? '';
  return chars.slice(0, 120 - ext.length).join('') + ext;
}

// The type to hand the share sheet. iOS adds the type's usual extension to the name when it
// differs ("photo.jpg" would go out as "photo.jpg.jpeg"), so there the name decides unless it has
// no extension. A generic type says nothing either way.
export function shareMimeType(filename: string, contentType: string, os: string): string | undefined {
  const type = contentType.split(';')[0].trim().toLowerCase();
  if (!type.includes('/') || type === 'application/octet-stream') return undefined;
  if (os === 'ios' && hasExtension(filename)) return undefined;
  return type;
}

// What to say when a download fails. The phone's downloader puts the HTTP status in its message:
// "Unable to download a file: response has status: 404".
export function downloadErrorText(e: unknown): string {
  const status = e instanceof ApiError ? e.status : Number(/(?:status|HTTP):?\s*(\d{3})\b/i.exec(e instanceof Error ? e.message : String(e))?.[1] ?? 0);
  if (status === 404) return 'This file is no longer on the server.';
  if (status === 401) return 'The server no longer accepts this phone.';
  if (e instanceof ApiError && e.status !== 0) return e.message;
  return "The file couldn't be downloaded. Tap to try again.";
}
