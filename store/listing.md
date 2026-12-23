# Google Play listing

What to enter in Play Console for OpenInbox Mobile (`com.czbd.openinbox`). Everything Play asks for is in this folder.

## Graphics

| What | File | Size |
| --- | --- | --- |
| App icon | `icon-512.png` | 512×512 PNG |
| Feature graphic | `feature-graphic.png` | 1024×500 PNG |
| Phone screenshots (upload in this order) | `screenshots/01-inbox.png` … `08-settings.png` | 1080×1920 PNG (9:16) |

The screenshots show sample mail only (`example.com`), no real addresses. Play needs at least two phone screenshots and takes up to eight; tablet screenshots are optional and can be skipped.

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
> • Swipe to archive or delete, with Undo, and choose what each swipe does
> • Select several, or everything in a folder, at once
> • Snooze until later, mark unread, star, move to inbox
> • Empty Trash and Spam, or delete forever
> • New-mail notifications, if you want them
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
> WHAT YOU NEED
> An OpenInbox server that has the Inbox API. The original OpenInbox doesn't include it yet, so set yours up from github.com/devrkb21/OpenInbox. It's free and runs in your own Cloudflare account.

**Bangla (bn-BD) translation**

> Short: নিজের OpenInbox server-এর mail app। নিজের domain, নিজের mail, কোনো বিজ্ঞাপন নেই।
>
> Full: OpenInbox Mobile হলো OpenInbox-এর app। OpenInbox একটি বিনামূল্যের, open-source email server, যা আপনার নিজের Cloudflare account-এ, আপনার নিজের domain-এ চলে।
>
> সেকেন্ডেই connect: computer-এ OpenInbox খুলে Settings → Devices → Connect a phone-এ যান, আর app দিয়ে code-টা scan করুন। App-এ কখনো password দিতে হয় না।
>
> • সব mailbox-এর Inbox, Sent, Archive, Spam, Trash, খোঁজা
> • Swipe করে archive বা delete, Undo-সহ; কোন swipe-এ কী হবে নিজে ঠিক করুন
> • একসাথে অনেকগুলো বা পুরো folder select, Trash আর Spam খালি করা
> • নতুন mail এলে notification
> • Reply, Reply all, Forward, attachment, Cc/Bcc, পরে পাঠানো
> • Admin-দের জন্য: user, inbox, domain, mail flow আর activity, phone থেকেই
> • কোনো analytics, বিজ্ঞাপন বা tracking নেই; mail শুধু আপনার নিজের server-এ যায়
>
> যা লাগবে: Inbox API আছে এমন একটি OpenInbox server। মূল OpenInbox-এ এটি এখনো নেই, তাই server বানান এখান থেকে: github.com/devrkb21/OpenInbox। এটি বিনামূল্যে, আর আপনার নিজের Cloudflare account-এ চলে।

## App details

| Field | Value |
| --- | --- |
| App category | Communication |
| Tags | Email, Productivity |
| Contact website | https://github.com/devrkb21/openinbox-mobile |
| Contact email | developers@coderzonebd.com |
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

> First release: connect by QR code; read, search, reply and send; swipe actions you can set; select all and empty Trash; attachments; send later; new-mail notifications; administration for admins.

## Upload checklist

1. Play Console → Create app: name **OpenInbox**, default language English (United States), App, Free.
2. Grow → Store presence → Main store listing: the texts above, the icon, the feature graphic and the eight screenshots. Add Bangla under Manage translations.
3. Store settings: category Communication, the contact email and website.
4. Policy → App content: privacy policy link, Ads (none), App access (see below), Content rating, Target audience, Data safety, and the declarations, with the answers above.
5. Testing → Internal testing: create a release, upload the `.aab` from the production build, add the release notes, add testers and install from Play.
6. When it works on a real phone: promote the release to Production and send it for review.

**App access.** The app needs an account on an OpenInbox server, so Google's reviewers can't get in on their own. Choose "All or some functionality is restricted" and give them a way in: a test account on a server kept for this, with the steps to connect (open the server in a browser, sign in, Settings → Devices → Connect a phone, type the code in the app with "Enter code manually"). Without this, the review is refused.

What to paste into Play Console → App content → App access → Add instructions (fill in the address and password; keep them out of this repository):

> Name: OpenInbox test account
> Username: the test user's email address
> Password: the test user's password
> Any other information:
> This app is the mobile client for a self-hosted OpenInbox mail server. To connect it:
> 1. On a computer, open <server address> and sign in with the username and password above.
> 2. Open Settings (top right menu) → Devices → Connect a phone. A QR code and a short code (like ABCD-EFGH) appear.
> 3. In the app, tap "Enter code manually", enter the server address and the short code, tap Connect, then click Allow on the computer.
> The inbox then opens in the app. You can read, reply and send mail from this account.

**Organization accounts** can publish to Production straight away; the 12-testers-for-14-days rule applies only to personal accounts.
