<div align="center">

<img src="assets/readme/icon.png" width="104" alt="OpenInbox Mobile icon">

# OpenInbox Mobile

**Your own email, on your own domains, in your pocket.**<br>
The open-source Android app for [OpenInbox](https://github.com/sums001/OpenInbox), the free email server that runs in your own Cloudflare account.

<a href="https://play.google.com/store/apps/details?id=com.czbd.openinbox"><img src="assets/readme/google-play.png" height="80" alt="Get it on Google Play"></a>

[![Download the APK](https://img.shields.io/badge/Download-APK-4f46e5?logo=android&logoColor=white)](https://github.com/devrkb21/openinbox-mobile/releases/latest)
[![Latest release](https://img.shields.io/github/v/release/devrkb21/openinbox-mobile?color=4f46e5)](https://github.com/devrkb21/openinbox-mobile/releases)
![Android 7 or newer](https://img.shields.io/badge/Android-7%2B-3ddc84?logo=android&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-4f46e5)](LICENSE)

[Screenshots](#screenshots) · [Get started](#get-started) · [Features](#features) · [Privacy](#privacy) · [Development](#development)

</div>

![OpenInbox: your own email, on your own domains](assets/readme/banner.webp)

## Screenshots

<table>
  <tr>
    <td width="25%"><a href="assets/readme/inbox.webp"><img src="assets/readme/inbox.webp" alt="Inbox"></a></td>
    <td width="25%"><a href="assets/readme/conversation.webp"><img src="assets/readme/conversation.webp" alt="A conversation with an attachment"></a></td>
    <td width="25%"><a href="assets/readme/compose.webp"><img src="assets/readme/compose.webp" alt="Writing a message"></a></td>
    <td width="25%"><a href="assets/readme/folders.webp"><img src="assets/readme/folders.webp" alt="Accounts and folders"></a></td>
  </tr>
  <tr>
    <td width="25%"><a href="assets/readme/dark.webp"><img src="assets/readme/dark.webp" alt="Inbox in dark mode"></a></td>
    <td width="25%"><a href="assets/readme/connect.webp"><img src="assets/readme/connect.webp" alt="Connecting a phone"></a></td>
    <td width="25%"><a href="assets/readme/admin.webp"><img src="assets/readme/admin.webp" alt="Administration"></a></td>
    <td width="25%"><a href="assets/readme/settings.webp"><img src="assets/readme/settings.webp" alt="Settings"></a></td>
  </tr>
</table>

## Get started

1. **Have an OpenInbox server.** [Setting one up](https://github.com/sums001/OpenInbox#deploy) is free and takes a Cloudflare account and a domain.
2. **Install the app** from [Google Play](https://play.google.com/store/apps/details?id=com.czbd.openinbox), or the [APK](https://github.com/devrkb21/openinbox-mobile/releases/latest).
3. **Connect.** In OpenInbox on your computer, open **Settings → Devices → Connect a phone**, scan the code with the app, and click **Allow**. Your password never goes into the app.

No computer at hand? Choose **Use an API key** in the app, with a key from **Settings → API keys** in OpenInbox.

> [!NOTE]
> **Is your server from before December 24, 2026?** Update it first: in your copy of OpenInbox on GitHub, open **Actions → Sync upstream → Run workflow** and enter `main` as the version. The latest release, 1.0.0, is from before the API the app uses.

> [!TIP]
> The Google Play version and the APK are signed with different keys, so one can't update the other. To switch, uninstall first.

## Features

**Your mail**
- Every folder, for all your mailboxes together or one at a time, and the same search as the web app.
- Several accounts and servers, side by side.
- Opens on the mail you last saw, also without a connection, then catches up.

**Act fast**
- Swipe to archive or delete, with Undo. You choose what each swipe does.
- Select several conversations, or everything in a folder. Empty Trash and Spam.
- Star, snooze, mark unread, move to inbox.

**Write**
- Reply, reply all and forward, with the original attachments.
- Attach photos and files, Cc and Bcc, send later.

**For admins**
- Allow the phone with admin access, and manage users, inboxes, domains and mail flow from it. Changes to the server's credentials stay in the web app.

**And**
- New-mail alerts, light and dark themes, and a notice when an update is out.

## Privacy

- **The app talks only to your server.** There is no OpenInbox Mobile server in between, and no analytics, ads or tracking.
- **Alerts say only that mail arrived**, and for which address. They never say who sent it or what it says. Your server sends them through Expo's push service and Google's Firebase.
- **Remote images stay blocked** until you load them, so senders can't tell when you read their mail.
- **The phone's key** is kept in Android's secure storage. Remove the phone in the app or in OpenInbox, and the key stops working.

Full text: [Privacy policy](PRIVACY.md).

## Development

One codebase in TypeScript with [Expo](https://expo.dev) (React Native). You need Node.js 22 or later, and an OpenInbox server to connect to.

```sh
npm install
npm start          # then press a for Android, w for the web
```

```sh
npm test           # unit tests
npm run typecheck
npm run lint
```

| Where | What |
| --- | --- |
| `src/app/` | The screens (Expo Router) |
| `src/api/` | The [Inbox API](https://github.com/sums001/OpenInbox/blob/main/API.md) client, and connecting by QR code |
| `src/accounts/` | Accounts, and their keys in secure storage |
| `src/components/`, `src/ui/` | Shared pieces, including the sandboxed mail view, and the design system |

More: [Architecture](docs/architecture.md) · [Connecting a phone](docs/connecting.md) · [Design](docs/design.md) · [Releasing](docs/release.md)

### Not built yet

- [ ] Signing in through the browser, for when you only have the phone
- [ ] Labels
- [ ] iOS

Ideas, bug reports and pull requests are welcome: [open an issue](https://github.com/devrkb21/openinbox-mobile/issues). For anything that touches the server, use [OpenInbox's issues](https://github.com/sums001/OpenInbox/issues).

## License

[MIT](LICENSE), like OpenInbox.

<sub>Google Play and the Google Play logo are trademarks of Google LLC.</sub>
