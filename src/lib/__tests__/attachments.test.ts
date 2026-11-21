import { ApiError } from '@/api/client';
import { downloadErrorText, fileKind, hasExtension, safeFilename, shareMimeType } from '../attachments';

describe('fileKind', () => {
  it('labels a file by its extension, or else by its type', () => {
    expect(fileKind('invoice-1042.pdf', 'application/pdf')).toBe('PDF');
    expect(fileKind('photo.jpeg', 'image/jpeg')).toBe('JPEG');
    expect(fileKind('scan', 'image/png')).toBe('PNG');
    expect(fileKind('notes', 'text/plain; charset=utf-8')).toBe('TXT');
    expect(fileKind('Keynote.numbers', 'application/x-iwork-numbers-sffnumbers')).toBe('FILE');
    expect(fileKind('clip', 'video/quicktime')).toBe('VID');
    expect(fileKind('', '')).toBe('FILE');
  });
});

describe('safeFilename', () => {
  it('keeps ordinary names', () => {
    expect(safeFilename('Invoice 1042.pdf')).toBe('Invoice 1042.pdf');
    expect(safeFilename('Résumé – 2026.docx')).toBe('Résumé – 2026.docx');
  });
  it('drops folders, hidden names and characters file systems refuse', () => {
    expect(safeFilename('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(safeFilename('.profile')).toBe('profile');
    expect(safeFilename('a:b*c?.txt')).toBe('a_b_c_.txt');
    expect(safeFilename('tab\there.txt')).toBe('tab_here.txt');
    expect(safeFilename('')).toBe('attachment');
    expect(safeFilename(' ... ')).toBe('attachment');
  });
  it('shortens long names and keeps the extension', () => {
    const name = safeFilename(`${'a'.repeat(300)}.pdf`);
    expect(Array.from(name)).toHaveLength(120);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

describe('shareMimeType', () => {
  it('gives Android the type, and iOS only for names without an extension', () => {
    expect(hasExtension('photo.jpg')).toBe(true);
    expect(hasExtension('README')).toBe(false);
    expect(shareMimeType('photo.jpg', 'image/jpeg', 'android')).toBe('image/jpeg');
    expect(shareMimeType('photo.jpg', 'image/jpeg', 'ios')).toBeUndefined();
    expect(shareMimeType('scan', 'Image/PNG', 'ios')).toBe('image/png');
    expect(shareMimeType('notes.txt', 'text/plain; charset=utf-8', 'android')).toBe('text/plain');
    expect(shareMimeType('blob', 'application/octet-stream', 'android')).toBeUndefined();
    expect(shareMimeType('blob', '', 'android')).toBeUndefined();
  });
});

describe('downloadErrorText', () => {
  it('explains a missing file, a refused phone, or a failure', () => {
    expect(downloadErrorText(new Error('Unable to download a file: response has status: 404'))).toBe('This file is no longer on the server.');
    expect(downloadErrorText(new ApiError(404, 'not_found', 'Attachment not found.'))).toBe('This file is no longer on the server.');
    expect(downloadErrorText(new Error('Unable to download a file: response has status 401'))).toBe('The server no longer accepts this phone.');
    expect(downloadErrorText(new Error('Unable to download https://x.test/api/v1/attachments/404: HTTP 500'))).toBe("The file couldn't be downloaded. Tap to try again.");
    expect(downloadErrorText(new ApiError(0, 'unreachable', "Can't reach x."))).toBe("The file couldn't be downloaded. Tap to try again.");
    expect(downloadErrorText(new ApiError(500, 'internal', 'Something broke.'))).toBe('Something broke.');
    expect(downloadErrorText(new Error('timeout'))).toBe("The file couldn't be downloaded. Tap to try again.");
  });
});
