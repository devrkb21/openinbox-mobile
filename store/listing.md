# Google Play listing

What to enter in Play Console for OpenInbox Mobile (`com.czbd.openinbox`). Graphics are in this folder: `icon-512.png` (app icon) and `feature-graphic.png` (1024×500). Phone screenshots go in `screenshots/`.

## Main store listing

**App name** (30 characters max)

> OpenInbox

**Short description** (80 max)

> Mail for your own OpenInbox server. Your domains, your mail, no ads.

**Full description** (4000 max)

> OpenInbox Mobile is the app for OpenInbox, the free, open-source email server that runs in your own Cloudflare account, on your own domains.
>
> CONNECT IN SECONDS
> In OpenInbox on your computer, open Settings → Devices → Connect a phone, and scan the code with the app. Your password never goes into the app. Remove the phone from the app or from OpenInbox at any time.
>
> ALL YOUR MAIL
> • Inbox, Starred, Sent, Drafts, Snoozed, Archive, Spam and Trash, for all your mailboxes or one
> • Search, like on the web
> • Several accounts and servers, side by side
> • Opens instantly with the mail you last saw, even offline
>
> ACT FAST
> • Swipe to archive or delete, with Undo
> • Select several at once
> • Snooze until later, mark unread, star, move to inbox
>
> WRITE
> • Reply, reply all and forward, with the original attachments
> • Attach photos and files
> • Cc, Bcc, and send later
>
> FOR ADMINS
> Allow a phone with admin access and manage your server on the go: users, inboxes, aliases, domains and their health, failed sends, blocked senders, and the activity log. Credentials stay on the web.
>
> PRIVATE BY DESIGN
> • The app talks only to your own server. No analytics, no ads, no tracking.
> • Remote images stay blocked until you load them, so senders can't see when you read their mail.
> • New-mail alerts say only that mail arrived, never what it says.
>
> OPEN SOURCE
> The app and the server are open source (MIT). Code and issues: github.com/devrkb21/openinbox-mobile
>
> You need an OpenInbox server to use this app. Setting one up is free: github.com/sums001/OpenInbox

**Bangla (bn-BD) translation**

> Short: নিজের OpenInbox server-এর mail app। নিজের domain, নিজের mail, কোনো বিজ্ঞাপন নেই।
>
> Full: OpenInbox Mobile হলো OpenInbox-এর app। OpenInbox একটি বিনামূল্যের, open-source email server, যা আপনার নিজের Cloudflare account-এ, আপনার নিজের domain-এ চলে।
>
> সেকেন্ডেই connect: computer-এ OpenInbox খুলে Settings → Devices → Connect a phone-এ যান, আর app দিয়ে code-টা scan করুন। App-এ কখনো password দিতে হয় না।
>
> • সব mailbox-এর Inbox, Sent, Archive, Spam, Trash, খোঁজা
> • Swipe করে archive বা delete, Undo-সহ
> • Reply, Reply all, Forward, attachment, Cc/Bcc, পরে পাঠানো
> • Admin-দের জন্য: user, inbox, domain, mail flow আর activity, phone থেকেই
> • কোনো analytics, বিজ্ঞাপন বা tracking নেই; mail শুধু আপনার নিজের server-এ যায়
>
> এই app ব্যবহার করতে একটি OpenInbox server লাগবে। বানানো বিনামূল্যে: github.com/sums001/OpenInbox

## App details

| Field | Value |
| --- | --- |
| App category | Communication |
| Tags | Email, Productivity |
| Contact website | https://github.com/devrkb21/openinbox-mobile |
| Contact email | _the publisher's support address (required)_ |
| Privacy policy | https://github.com/devrkb21/openinbox-mobile/blob/main/PRIVACY.md |
| Ads | No ads |
| Price | Free |

## App content

**Data safety.** The app sends data only to the user's own server, not to the developer. Google's definition of "collected" covers data sent off the device, including to a server the user chooses, so declare what the app sends and say it isn't shared:

| Data type | Collected | Shared | Purpose | Optional |
| --- | --- | --- | --- | --- |
| Personal info: email address, name | Yes | No | App functionality, account management | No |
| Messages: emails | Yes | No | App functionality | No |
| Photos and videos; files and docs | Yes | No | App functionality (attachments the user picks) | Yes |
| Device or other IDs (push token) | Yes | No | App functionality (new-mail alerts) | Yes |

- Data is encrypted in transit: **Yes** (HTTPS only; plain HTTP is refused except for a server on the same machine, for development).
- Users can request deletion: **Yes**: Remove account in the app; mail is deleted on their own server.
- Not collected: location, contacts, calendar, health, financial info, web history, app activity, analytics, crash logs.

**Content rating (IARC questionnaire).** Category: Communication. Answer no to violence, sexual content, profanity, drugs and gambling. Users can communicate with other people (email): yes. The app doesn't share the user's location. No purchases.

**Target audience.** 18 and over (an email app for people who run or use their own mail server). Not designed for children.

**Government, financial, health, news app declarations.** None apply.

**Permissions.** Camera: scanning the QR code that connects the phone. Notifications (Android 13+): new-mail alerts, when the user turns them on.

## Release notes (first release)

> First release: connect by QR code, read, search, reply and send; swipe actions; attachments; send later; administration for admins.
