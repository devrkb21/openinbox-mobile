# Architecture

## The app

| Part | Choice | Why |
| --- | --- | --- |
| Framework | Expo (React Native), TypeScript | One codebase for Android and iOS, in the language OpenInbox is written in. The request and response types can come straight from OpenInbox's shared schemas. |
| Navigation | Expo Router | File-based routes, deep links (`openinbox://`) built in. |
| Server state | TanStack Query | Same as the OpenInbox web app: caching, retries, refetch on focus. |
| Offline cache | SQLite (`expo-sqlite`) | Recent threads and messages, so the app opens instantly and works offline. |
| Secrets | `expo-secure-store` | Device tokens live in the Android Keystore or iOS Keychain. |
| QR scanning | `expo-camera` | Built-in barcode scanning. |
| Browser sign-in | `expo-web-browser` | Custom Tabs and `ASWebAuthenticationSession`, see [Connecting a phone](connecting.md). |
| Mail rendering | WebView, sandboxed | HTML mail shown without scripts. Remote images are blocked until allowed, as in the web app. |

## Talking to the server

The app talks only to the user's own OpenInbox server, through the **Inbox API** (`/api/v1`). It authenticates with a device token issued to that phone.

The Inbox API already covers:
- the user and their mailboxes;
- threads (list, read, archive, trash, star, read state, labels);
- search;
- messages (list, read, send, cancel a scheduled send);
- attachment downloads.

It is in OpenInbox since [sums001/OpenInbox#8](https://github.com/sums001/OpenInbox/pull/8).

Still needed on the server, each as its own upstream issue and pull request:

1. **Device tokens:** pairing by QR code, browser sign-in, and a Devices list to revoke them ([Connecting a phone](connecting.md)).
2. **Changes feed:** `GET /api/v1/changes?since=<cursor>` returns what changed since the last sync, so the app fetches only that. Each mailbox already keeps a `state` counter that every change bumps.
3. **Compose:** drafts, attachment upload, contact suggestions, the signature.
4. **Push registration:** a device registers where its notifications go (below).

## Notifications

OpenInbox already sends Web Push to browsers: encrypted with the browser's key (RFC 8291) and signed with the server's VAPID key. The hard part for a self-hosted app is that a server can't be handed the app publisher's Firebase or Apple credentials. So:

- **Android: [UnifiedPush](https://unifiedpush.org).** The app registers with a UnifiedPush distributor on the phone, such as ntfy, which gives it a Web Push endpoint. The server sends to that endpoint exactly as it does to a browser, and only the phone can decrypt the message. The server needs to accept these endpoints for registered devices: HTTPS only, no private addresses.
- **iOS: a push gateway.** Apple delivers only with the app's own key, so the project runs a small open-source gateway that forwards a server's encrypted push to Apple. The gateway can't read it. Without the gateway, the iOS app checks for new mail in the background.
- **What a notification shows:** by default the sender only, as in the web app. Subject previews are opt-in.

## Releases

- **Builds:** GitHub Actions on every tag.
- **Android:** APKs on GitHub Releases, F-Droid (UnifiedPush keeps the app free of proprietary push libraries) and Google Play.
- **iOS:** TestFlight, then the App Store.
