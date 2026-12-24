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

Also in OpenInbox: connecting phones by QR code and the Devices list ([Connecting a phone](connecting.md)), administration from a phone, new-mail alerts, and actions on a whole folder.

Not built yet:

1. **Browser sign-in**, for when you only have the phone.
2. **Changes feed:** `GET /api/v1/changes?since=<cursor>` would return what changed since the last sync, so the app fetches only that. Until then it asks for the list again every 30 seconds while it's open.
3. **Compose:** drafts, contact suggestions and the signature.

## Notifications

A phone connected by QR code can register for alerts (`POST /api/v1/device/push`). When mail arrives, the server asks Expo's push service to alert it, which delivers through Google's Firebase Cloud Messaging. The Firebase credentials belong to the app's publisher and stay with Expo, so no server needs them.

An alert says only that mail arrived and for which address: Expo and Google never see the sender, the subject or the text.

## Releases

- **Android:** Google Play, and an APK on GitHub Releases. Built with EAS; see [Releasing](release.md).
- **iOS:** not yet.
