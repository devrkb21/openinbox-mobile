import type { Address, Attachment, Message } from '@/api/types';
import { composeRequest, describeFile, draftFor, fitAttachments, forwardSubject, hasChanges, recipientText, type PendingFile } from '../compose';
import { fullDate } from '../format';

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
