# OpenInbox Mobile

A native, open-source mobile app for [OpenInbox](https://github.com/sums001/OpenInbox), the free, self-hosted email that runs in your own Cloudflare account.

It works with **any** OpenInbox server: point it at yours (`mail.example.com`), connect, and read and send your mail from your phone, with notifications.

> **Status: early development.** The first screens work against a real OpenInbox server: connect by scanning a QR code (or typing the code under it), read and search your mail, reply and send, star, archive, delete. Browser sign-in, notifications and offline mail come next. Nothing to install from a store yet. The work on the OpenInbox side is tracked upstream in [sums001/OpenInbox#49](https://github.com/sums001/OpenInbox/issues/49).

## What it will do

- **Connect in seconds.** Scan a QR code shown in OpenInbox on your computer, or sign in through your server's own sign-in page in the phone's browser. Your password never goes into the app. See [Connecting a phone](docs/connecting.md).
- **Any server, several accounts.** Every OpenInbox is self-hosted, so the app asks for the server's address. You can add more than one account and server.
- **Mail.** All your mailboxes and folders, threads, search, labels. Read, reply, forward, archive, star, snooze, move to trash.
- **Notifications** that work without the app's publisher holding your server's keys: UnifiedPush on Android, a small push gateway for iOS.
- **Offline.** Recent mail is kept on the phone, so it opens instantly and can be read without a connection.
- **Private by default.** Remote images stay blocked until you allow them, as in the web app.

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
