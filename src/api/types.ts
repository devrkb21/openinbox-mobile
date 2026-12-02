// Shapes of OpenInbox's Inbox API (/api/v1), as documented in the server's API.md.

export interface Address {
  name: string;
  address: string;
}

export type Role = 'owner' | 'admin' | 'member';

export interface Me {
  // role: older servers don't send it.
  user: { id: number; email: string; name: string; role?: Role };
  // kind: 'device' for a phone connected by QR code; 'key' for an API key made by hand. Older
  // servers don't send it.
  key: { id: number; kind?: 'key' | 'device'; scopes: Scope[]; mailboxIds: number[] | null };
}

// 'admin': a phone an admin allowed to manage the server too (the admin API, /api/v1/admin).
export type Scope = 'read' | 'send' | 'modify' | 'admin';

export interface Mailbox {
  id: number;
  address: string;
  displayName: string;
  kind: 'personal' | 'shared';
  canSend: boolean;
  addresses: string[];
}

export const VIEWS = ['inbox', 'starred', 'sent', 'drafts', 'snoozed', 'archive', 'allmail', 'spam', 'trash'] as const;
export type View = (typeof VIEWS)[number];

export interface ThreadSummary {
  id: number;
  mailboxId: number;
  folder: string;
  subject: string;
  snippet: string;
  participants: Address[];
  messageCount: number;
  unreadCount: number;
  draftCount: number;
  hasAttachments: boolean;
  starred: boolean;
  lastMessageAt: number;
  snoozedUntil: number | null;
  labels: number[];
}

export interface Attachment {
  id: number;
  filename: string;
  contentType: string;
  size: number;
  inline: boolean;
  contentId: string | null;
  stored: boolean;
}

export interface Message {
  id: number;
  direction: 'in' | 'out';
  status: string;
  from: Address;
  to: Address[];
  cc: Address[];
  bcc?: Address[];
  replyTo: Address | null;
  subject: string;
  snippet: string;
  sentAt: number;
  isRead: boolean;
  text: string;
  html: string | null;
  htmlDeferred?: boolean;
  messageId: string | null;
  attachments: Attachment[];
}

export interface ThreadDetail {
  thread: ThreadSummary;
  messages: Message[];
}

export interface ThreadPage {
  threads: ThreadSummary[];
  nextCursor: string | null;
}

// snooze needs `until` (milliseconds); see InboxApi.act. delete is for good, and the server only
// does it to conversations already in Trash or Spam.
export type ThreadAction = 'read' | 'unread' | 'star' | 'unstar' | 'archive' | 'inbox' | 'spam' | 'notspam' | 'trash' | 'delete' | 'snooze' | 'unsnooze';

// A file to send: `content` is base64. Up to 10, at most 20 MB each and 25 MB together.
export interface OutgoingAttachment {
  filename: string;
  contentType: string;
  content: string;
}

export interface SendInput {
  from: string;
  to: (string | Address)[];
  cc?: (string | Address)[];
  bcc?: (string | Address)[];
  subject: string;
  text: string;
  inReplyTo?: number;
  // Milliseconds since the epoch; more than a minute ahead schedules the message.
  sendAt?: number;
  attachments?: OutgoingAttachment[];
}

export interface SendResult {
  id: number;
  threadId: number;
  status: 'sent' | 'scheduled' | 'failed' | 'sending' | 'draft';
  error: string | null;
  // Set when a failed send will be retried by the server; without it, the failure is final.
  retryAt?: number | null;
  sendAt?: number | null;
}

export const ATTACHMENT_LIMITS = { count: 10, each: 20 * 1024 * 1024, total: 25 * 1024 * 1024 };
