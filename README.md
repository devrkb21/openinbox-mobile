# OpenInbox Mobile

A native, open-source mobile app for [OpenInbox](https://github.com/sums001/OpenInbox), the free, self-hosted email that runs in your own Cloudflare account.

[**Get it on Google Play**](https://play.google.com/store/apps/details?id=com.czbd.openinbox), or download the APK from [Releases](https://github.com/devrkb21/openinbox-mobile/releases/latest).

It works with any OpenInbox server that has the Inbox API: point it at yours (`mail.example.com`), connect, and read and send your mail from your phone.

> **Status: 1.0.0 is on Google Play** for Android 7 and newer.
>
> **Your server needs the Inbox API, which OpenInbox itself doesn't have yet:** it's proposed in [sums001/OpenInbox#8](https://github.com/sums001/OpenInbox/pull/8). Until it's merged, the app connects only to a server running the [`deploy` branch of this fork](https://github.com/devrkb21/OpenInbox/tree/deploy), which has everything the app uses. Progress is tracked in [sums001/OpenInbox#49](https://github.com/sums001/OpenInbox/issues/49).
>
> Not yet built: browser sign-in, labels and an iOS release.

## What it does

- **Connect in seconds.** Scan the QR code OpenInbox shows on your computer (or type the code under it) and click Allow there. Your password never goes into the app. See [Connecting a phone](docs/connecting.md).
- **Any server, several accounts.** Every OpenInbox is self-hosted, so the app asks for the server's address. Add more than one account and server, and switch between them. Removing an account also disconnects the phone in OpenInbox.
- **Your mail.** Inbox, Starred, Sent, Drafts, Snoozed, Archive, Spam and Trash, of all your mailboxes or one. Search like the web app.
- **Act fast.** Swipe to archive or delete, with Undo. Long-press to select several. Star from the list.
- **Conversations.** Reply, reply all and forward. Open or share attachments. Snooze, mark unread, spam, move to inbox. See every recipient.
- **Writing.** Attach photos and files, Cc and Bcc, send later, forward with the original attachments. The app asks before throwing away a message you were writing.
- **Opens at once.** The mail you last saw is kept on the phone, so the app opens on it, also without a connection, then catches up. New mail shows up every 30 seconds, and when you come back to the app.
- **Administration, for admins.** Allow the phone with Admin access when connecting it, and manage the server from Settings → Administration: an overview with problems, users (add, edit, reset passwords and two-factor), inboxes (aliases and members), domains (health, repair, catch-all, DMARC), mail flow (failed sends, suppressed and blocked addresses) and activity. Changes to the server's credentials stay in the web app. Needs [sums001/OpenInbox#58](https://github.com/sums001/OpenInbox/pull/58).
- **New-mail notifications.** Your server sends the alert, and it says only that mail arrived and for which address, never who sent it or what it says. Needs [sums001/OpenInbox#62](https://github.com/sums001/OpenInbox/pull/62).
- **Private by default.** Remote images stay blocked until you allow them, as in the web app (or turn them on in Settings). Light, dark or system theme.

## Planned

- **Browser sign-in** for when you only have the phone.
- **Labels**, once the Inbox API lists them.
- **Releases:** an APK on GitHub, then F-Droid, Google Play and the App Store.

## How it fits together

- **App:** [Expo](https://expo.dev) (React Native) with TypeScript, the same language as OpenInbox, so contributors can work on both. One codebase for Android and iOS.
- **Data:** the app talks only to your server, through OpenInbox's Inbox API (`/api/v1`) with a token issued to this device. There is no OpenInbox Mobile server in between.
- **Notifications:** your server sends the push itself, encrypted (Web Push, RFC 8030 and RFC 8291), as it already does for browsers.

More in [Architecture](docs/architecture.md).

## Roadmap

| Phase | What |
| --- | --- |
| 0. Agree on the API | Settle device sign-in, QR pairing, sync and push with the OpenInbox maintainers ([#49](https://github.com/sums001/OpenInbox/issues/49)). |
| 1. Server | Device tokens and the Devices list, QR pairing, browser sign-in, a changes feed for sync, drafts and attachment upload, push registration. Each is its own upstream issue and pull request. |
| 2. Android MVP | Add a server, connect (QR or browser), mailboxes and folders, read threads, compose, reply, forward, archive, trash, star, search. |
| 3. Notifications and offline | UnifiedPush, offline cache, attachments, several accounts. |
| 4. iOS and releases | iOS build and push gateway. Releases on GitHub (APK), F-Droid, Google Play and the App Store. |

## Running it

You need Node.js 22 or later, and an OpenInbox server that has the Inbox API ([sums001/OpenInbox#8](https://github.com/sums001/OpenInbox/pull/8)).

```sh
npm install
npm start          # then press a for Android, i for iOS, w for the web
```

To connect, open **Settings → Devices → Connect a phone** in OpenInbox and scan the code (or type it). This needs an OpenInbox with QR pairing ([sums001/OpenInbox#53](https://github.com/sums001/OpenInbox/pull/53)). On an older OpenInbox, choose **Connect with an API key** instead: in OpenInbox, **Settings → API keys**, create one with Read, Send and Modify, and paste it into the app. The web build also needs the server to allow browser apps ([sums001/OpenInbox#51](https://github.com/sums001/OpenInbox/pull/51)); the Android and iOS apps don't.

```sh
npm test           # unit tests
npm run typecheck
npm run lint
```

The code:
- `src/app/`: the screens (Expo Router).
- `src/api/`: the Inbox API client, and connecting by QR code (`pairing.ts`).
- `src/accounts/`: accounts and tokens in secure storage.
- `src/components/`: shared pieces, including the sandboxed mail view.

## Contributing

The plan is open for discussion: open an issue here, or comment on [sums001/OpenInbox#49](https://github.com/sums001/OpenInbox/issues/49) for anything that touches the server.

## License

[MIT](LICENSE), like OpenInbox.
