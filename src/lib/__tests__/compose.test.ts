import type { Address, Attachment, Message } from '@/api/types';
import {
  attachmentSummary,
  commitRecipients,
  composeRequest,
  describeFile,
  draftFor,
  editRecipient,
  fileLook,
  fitAttachments,
  forwardSubject,
  hasChanges,
  recipientLabel,
  recipientList,
  recipientsFrom,
  recipientString,
  recipientText,
  removeLastRecipient,
  removeRecipient,
  typeRecipients,
  type PendingFile,
  type RecipientValue,
} from '../compose';
import { fullDate, parseRecipients } from '../format';

const ann: Address = { name: 'Ann', address: 'ann@x.test' };
const bob: Address = { name: '', address: 'bob@x.test' };
const carl: Address = { name: 'Carl', address: 'carl@x.test' };
const me: Address = { name: 'Me', address: 'me@mine.test' };
const senders = ['me@mine.test', 'team@mine.test'];

function message(m: Partial<Message> = {}): Message {
  return {
    id: 42,
    direction: 'in',
    status: 'received',
    from: ann,
    to: [me],
    cc: [],
    replyTo: null,
    subject: 'Invoice',
    snippet: '',
    sentAt: Date.UTC(2026, 10, 18, 9, 30),
    isRead: true,
    text: 'Hi\r\nThere',
    html: null,
    messageId: null,
    attachments: [],
    ...m,
  };
}

function attachment(a: Partial<Attachment>): Attachment {
  return { id: 1, filename: 'a.pdf', contentType: 'application/pdf', size: 1000, inline: false, contentId: null, stored: true, ...a };
}

const MB = 1024 * 1024;
const file = (filename: string, size: number): PendingFile => ({ key: filename, filename, contentType: 'application/pdf', size, source: { kind: 'uri', uri: `file:///${filename}` } });

describe('composeRequest', () => {
  it('reads the mode and message from the params', () => {
    expect(composeRequest({})).toEqual({ mode: 'new' });
    expect(composeRequest({ mode: 'replyAll', messageId: '7' })).toEqual({ mode: 'replyAll', messageId: 7 });
    expect(composeRequest({ mode: 'forward', messageId: '7' })).toEqual({ mode: 'forward', messageId: 7 });
  });
  it('still takes the older ?replyTo=', () => {
    expect(composeRequest({ replyTo: '9' })).toEqual({ mode: 'reply', messageId: 9 });
  });
  it('starts a new message when the params make no sense', () => {
    expect(composeRequest({ mode: 'reply' })).toEqual({ mode: 'new' });
    expect(composeRequest({ mode: 'forward', messageId: 'abc' })).toEqual({ mode: 'new' });
    expect(composeRequest({ mode: 'delete', messageId: '7' })).toEqual({ mode: 'new' });
  });
});

describe('draftFor', () => {
  it('starts a new message from the first address you can send from', () => {
    expect(draftFor('new', undefined, senders)).toMatchObject({ mode: 'new', from: 'me@mine.test', to: '', cc: '', body: '', attachments: [] });
    expect(draftFor('new', undefined, []).from).toBe('');
  });

  it('replies to the sender, from the address the message came to', () => {
    const d = draftFor('reply', message({ to: [bob, { name: '', address: 'Team@Mine.test' }] }), senders);
    expect(d.from).toBe('team@mine.test');
    expect(d.to).toBe('Ann <ann@x.test>');
    expect(d.cc).toBe('');
    expect(d.subject).toBe('Re: Invoice');
    expect(d.body).toContain('Ann <ann@x.test> wrote:\n> Hi\n> There');
    expect(d.inReplyTo).toBe(42);
  });

  it('replies to Reply-To when there is one, and to the recipient of mail you sent', () => {
    expect(draftFor('reply', message({ replyTo: carl }), senders).to).toBe('Carl <carl@x.test>');
    const sent = draftFor('reply', message({ direction: 'out', from: { name: 'Me', address: 'team@mine.test' }, to: [bob, carl] }), senders);
    expect(sent.to).toBe('bob@x.test');
    expect(sent.from).toBe('team@mine.test');
  });

  it('replies to all: the sender, with everyone else in Cc but you, once each', () => {
    const d = draftFor(
      'replyAll',
      message({ to: [me, bob, { name: '', address: 'TEAM@mine.test' }], cc: [carl, { name: 'Bob again', address: 'BOB@x.test' }, { name: 'Ann', address: 'ann@x.test' }] }),
      senders,
    );
    expect(d.to).toBe('Ann <ann@x.test>');
    expect(d.cc).toBe('bob@x.test, Carl <carl@x.test>');
    expect(d.inReplyTo).toBe(42);
  });

  it('replies to all of mail you sent: the same people again', () => {
    const d = draftFor('replyAll', message({ direction: 'out', from: me, to: [bob, me], cc: [carl] }), senders);
    expect(d.to).toBe('bob@x.test');
    expect(d.cc).toBe('Carl <carl@x.test>');
  });

  it('keeps a name with a comma out of the field, where it would split the address', () => {
    expect(recipientText([{ name: 'Doe, Jane', address: 'jane@x.test' }, ann])).toBe('jane@x.test, Ann <ann@x.test>');
  });

  it('forwards with the original under a header, and its stored attachments', () => {
    const m = message({
      cc: [carl],
      attachments: [
        attachment({ id: 1, filename: 'invoice.pdf', size: 2000 }),
        attachment({ id: 2, filename: 'logo.png', inline: true, contentId: 'logo' }),
        attachment({ id: 3, filename: 'big.zip', stored: false }),
      ],
    });
    const d = draftFor('forward', m, senders);
    expect(d.mode).toBe('forward');
    expect(d.to).toBe('');
    expect(d.subject).toBe('Fwd: Invoice');
    expect(d.inReplyTo).toBeUndefined();
    expect(d.body).toBe(
      `\n\n---------- Forwarded message ---------\nFrom: Ann <ann@x.test>\nDate: ${fullDate(m.sentAt)}\nSubject: Invoice\nTo: Me <me@mine.test>\nCc: Carl <carl@x.test>\n\nHi\nThere`,
    );
    expect(d.attachments).toEqual([{ key: 'attachment-1', filename: 'invoice.pdf', contentType: 'application/pdf', size: 2000, source: { kind: 'attachment', id: 1 } }]);
    expect(d.notice).toBe("1 attachment isn't kept on the server, so it can't be forwarded.");
  });

  it("doesn't double Fwd:", () => {
    expect(forwardSubject('Fwd: Invoice')).toBe('Fwd: Invoice');
    expect(forwardSubject('FW: Invoice')).toBe('FW: Invoice');
    expect(forwardSubject('Re: Invoice')).toBe('Fwd: Re: Invoice');
  });
});

describe('fitAttachments', () => {
  it('adds files that fit', () => {
    const r = fitAttachments([file('a.pdf', MB)], [file('b.pdf', 2 * MB)]);
    expect(r.files.map((f) => f.filename)).toEqual(['a.pdf', 'b.pdf']);
    expect(r.problem).toBe('');
  });

  it('leaves out a file over 20 MB', () => {
    const r = fitAttachments([], [file('huge.mov', 21 * MB), file('ok.pdf', MB)]);
    expect(r.files.map((f) => f.filename)).toEqual(['ok.pdf']);
    expect(r.problem).toBe('huge.mov is over 20 MB, the most for one file.');
  });

  it('stops at 10 files', () => {
    const current = Array.from({ length: 9 }, (_, i) => file(`${i}.pdf`, 10));
    const r = fitAttachments(current, [file('x.pdf', 10), file('y.pdf', 10), file('z.pdf', 10)]);
    expect(r.files).toHaveLength(10);
    expect(r.problem).toBe('A message can have 10 attachments at most, so 2 files were left out.');
  });

  it('keeps the total under 25 MB', () => {
    const r = fitAttachments([file('a.pdf', 15 * MB)], [file('b.pdf', 8 * MB), file('c.pdf', 5 * MB), file('d.pdf', 3 * MB)]);
    expect(r.files.map((f) => f.filename)).toEqual(['a.pdf', 'b.pdf']);
    expect(r.problem).toBe('Attachments can be 25 MB together at most, so c.pdf and d.pdf were left out.');
  });

  it("says when a forward's files don't all fit", () => {
    const m = message({ attachments: [attachment({ id: 1, filename: 'a.mov', size: 18 * MB }), attachment({ id: 2, filename: 'b.mov', size: 18 * MB })] });
    const d = draftFor('forward', m, senders);
    expect(d.attachments.map((a) => a.filename)).toEqual(['a.mov']);
    expect(d.notice).toBe('Attachments can be 25 MB together at most, so b.mov was left out.');
  });
});

describe('hasChanges', () => {
  const start = draftFor('reply', message(), senders);
  it('is false for an untouched draft, or one only touched by spaces', () => {
    expect(hasChanges(start, start)).toBe(false);
    expect(hasChanges(start, { ...start, to: `${start.to} ` })).toBe(false);
  });
  it('is true once something is written, addressed or attached', () => {
    expect(hasChanges(start, { ...start, body: `Thanks!${start.body}` })).toBe(true);
    expect(hasChanges(start, { ...start, cc: 'bob@x.test' })).toBe(true);
    expect(hasChanges(start, { ...start, attachments: [file('a.pdf', 1)] })).toBe(true);
  });
  it('counts removing a forwarded attachment', () => {
    const fwd = draftFor('forward', message({ attachments: [attachment({})] }), senders);
    expect(hasChanges(fwd, { ...fwd, attachments: [] })).toBe(true);
  });
});

describe('describeFile', () => {
  it('names and types a picked file', () => {
    expect(describeFile({ name: 'report.pdf', uri: 'file:///cache/x', mimeType: 'application/pdf' })).toEqual({ filename: 'report.pdf', contentType: 'application/pdf' });
    expect(describeFile({ uri: 'file:///cache/ImagePicker/My%20Photo.png' })).toEqual({ filename: 'My Photo.png', contentType: 'image/png' });
    expect(describeFile({ uri: 'content://media/external/images/1234', mimeType: 'image/jpeg' })).toEqual({ filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(describeFile({ uri: 'content://x/1', mimeType: null })).toEqual({ filename: 'file', contentType: 'application/octet-stream' });
  });
  it('names a JPEG copy of a HEIC photo .jpg', () => {
    expect(describeFile({ name: 'IMG_0001.HEIC', uri: 'file:///x.jpg', mimeType: 'image/jpeg' })).toEqual({ filename: 'IMG_0001.jpg', contentType: 'image/jpeg' });
  });
});

describe('recipient chips', () => {
  const none: RecipientValue = { chips: [], text: '' };
  const addresses = (v: RecipientValue) => v.chips.map((a) => a.address);

  it("turns a draft's recipients into chips, and back into the same text", () => {
    const text = 'Ann <ann@x.test>, bob@x.test';
    const v = recipientsFrom(text);
    expect(v).toEqual({ chips: [ann, bob], text: '' });
    expect(recipientString(v)).toBe(text);
    expect(recipientList(v)).toEqual(parseRecipients(text));
    expect(recipientsFrom('')).toEqual(none);
  });

  it('keeps what is typed as text until it is finished', () => {
    expect(typeRecipients(none, 'ann@x.te')).toEqual({ chips: [], text: 'ann@x.te' });
    expect(typeRecipients(none, 'Ann ')).toEqual({ chips: [], text: 'Ann ' });
    expect(typeRecipients(none, 'Ann Lee <ann@x.te')).toEqual({ chips: [], text: 'Ann Lee <ann@x.te' });
  });

  it('finishes a recipient on a comma, a semicolon or a new line', () => {
    expect(typeRecipients(none, 'ann@x.test,')).toEqual({ chips: [{ name: '', address: 'ann@x.test' }], text: '' });
    expect(typeRecipients(none, 'ann@x.test;bo')).toEqual({ chips: [{ name: '', address: 'ann@x.test' }], text: 'bo' });
    expect(typeRecipients({ chips: [bob], text: '' }, 'Ann <ann@x.test>\n')).toEqual({ chips: [bob, ann], text: '' });
  });

  it('finishes a whole address on a space, with or without a name', () => {
    expect(typeRecipients(none, 'ann@x.test ')).toEqual({ chips: [{ name: '', address: 'ann@x.test' }], text: '' });
    expect(typeRecipients(none, 'Ann Lee <ann@x.test> ')).toEqual({ chips: [{ name: 'Ann Lee', address: 'ann@x.test' }], text: '' });
  });

  it('takes several pasted addresses at once', () => {
    expect(addresses(typeRecipients(none, 'ann@x.test, bob@x.test; carl@x.test,'))).toEqual(['ann@x.test', 'bob@x.test', 'carl@x.test']);
    expect(addresses(commitRecipients({ chips: [], text: 'ann@x.test bob@x.test' }))).toEqual(['ann@x.test', 'bob@x.test']);
  });

  it('makes a chip of anything on Enter or blur, so a wrong address shows', () => {
    expect(commitRecipients({ chips: [ann], text: ' nobody ' })).toEqual({ chips: [ann, { name: '', address: 'nobody' }], text: '' });
    expect(commitRecipients({ chips: [ann], text: '  ' })).toEqual({ chips: [ann], text: '' });
    const untouched = { chips: [ann], text: '' };
    expect(commitRecipients(untouched)).toBe(untouched);
  });

  it('adds an address once, whatever its case', () => {
    expect(typeRecipients({ chips: [ann], text: '' }, 'ANN@x.test,')).toEqual({ chips: [ann], text: '' });
    expect(addresses(recipientsFrom('bob@x.test, Bob <BOB@x.test>'))).toEqual(['bob@x.test']);
  });

  it('removes a chip, and the last one on Backspace in an empty input', () => {
    const v = { chips: [ann, bob, carl], text: '' };
    expect(removeRecipient(v, 1).chips).toEqual([ann, carl]);
    expect(removeLastRecipient(v).chips).toEqual([ann, bob]);
    const typing = { chips: [ann], text: 'b' };
    expect(removeLastRecipient(typing)).toBe(typing);
    expect(removeLastRecipient(none)).toBe(none);
  });

  it('puts a chip back in the input to correct it, finishing what was typed', () => {
    expect(editRecipient({ chips: [ann, { name: '', address: 'bob@x' }], text: 'carl@x.test' }, 1)).toEqual({ chips: [ann, { name: '', address: 'carl@x.test' }], text: 'bob@x' });
    expect(editRecipient({ chips: [ann], text: '' }, 0)).toEqual({ chips: [], text: 'Ann <ann@x.test>' });
  });

  it('sends the chips and what is still being typed', () => {
    const v = { chips: [ann, { name: 'Doe, Jane', address: 'jane@x.test' }], text: ' bob@x.test ' };
    expect(recipientString(v)).toBe('Ann <ann@x.test>, jane@x.test, bob@x.test');
    expect(recipientList(v)).toEqual([ann, { name: '', address: 'jane@x.test' }, bob]);
    expect(recipientList(none)).toEqual([]);
  });

  it('labels a chip with the name, or the address without one', () => {
    expect(recipientLabel(ann)).toBe('Ann');
    expect(recipientLabel(bob)).toBe('bob@x.test');
  });

  it("doesn't count a draft turned into chips as a change", () => {
    const start = draftFor('replyAll', message({ to: [me, bob], cc: [carl] }), senders);
    const now = { ...start, to: recipientString(recipientsFrom(start.to)), cc: recipientString(recipientsFrom(start.cc)) };
    expect(hasChanges(start, now)).toBe(false);
    expect(hasChanges(start, { ...now, to: recipientString(typeRecipients(recipientsFrom(start.to), 'x')) })).toBe(true);
  });
});

describe('attachments row', () => {
  it('counts the files and adds up their sizes', () => {
    expect(attachmentSummary([file('a.pdf', 340 * 1024)])).toBe('1 attachment · 340 KB');
    expect(attachmentSummary([file('a.pdf', 3 * MB), file('b.pdf', 1.2 * MB)])).toBe('2 attachments · 4.2 MB');
    expect(attachmentSummary([file('a.pdf', 0), file('b.pdf', 0)])).toBe('2 attachments');
  });

  it('picks a picture for a file from its type, else its name', () => {
    expect(fileLook('IMG_1.jpg', 'image/jpeg')).toBe('image');
    expect(fileLook('clip', 'video/quicktime')).toBe('video');
    expect(fileLook('memo.m4a', 'audio/mp4')).toBe('audio');
    expect(fileLook('invoice.pdf', 'application/octet-stream')).toBe('pdf');
    expect(fileLook('invoice', 'application/pdf')).toBe('pdf');
    expect(fileLook('rows.csv', 'text/csv')).toBe('sheet');
    expect(fileLook('book.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('sheet');
    expect(fileLook('all.zip', 'application/zip')).toBe('archive');
    expect(fileLook('notes', 'text/plain; charset=utf-8')).toBe('text');
    expect(fileLook('letter.docx', 'application/octet-stream')).toBe('text');
    expect(fileLook('thing', 'application/octet-stream')).toBe('file');
  });
});
