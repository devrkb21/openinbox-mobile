# Privacy policy

_OpenInbox Mobile, published on Google Play by Coder Zone BD. Last updated: 2 December 2026._

OpenInbox Mobile is an email app for [OpenInbox](https://github.com/sums001/OpenInbox), a mail server that you, or whoever runs your mail, host in your own Cloudflare account. The app is open source; this policy describes exactly what the code in this repository does.

## The short version

- Your mail goes only between your phone and **your own OpenInbox server**. It never passes through us, and we have no servers that receive it.
- We collect **nothing**: no analytics, no ads, no tracking, no crash reports, no account with us.
- New-mail notifications say only that new mail arrived, never who sent it or what it says.

## What the app handles, and where it goes

| What | Why | Where it goes |
| --- | --- | --- |
| Your mail: messages, attachments, addresses, folders | To show, search and send your mail | Between your phone and your OpenInbox server only. The mail you last saw is kept on your phone for a day, so the app opens without a connection. |
| The key your server gives this phone when you connect it | To sign in to your server | Kept in the phone's secure storage (Android Keystore, iOS Keychain). Sent only to your server. |
| Your server's address, your name and email | To show your accounts | Kept on your phone. |
| Photos and files you choose to attach | To send them with a message | Sent to your server with the message. The app sees only the files you pick. |
| The camera | To scan the QR code that connects the phone | The image stays on the phone and isn't stored; only the code read from it is used. |
| The phone's make and model (e.g. "Google Pixel 8") | So your server can list this phone under Settings → Devices | Sent to your server when you connect. |
| A push token, when notifications are on | So your server can tell the phone that new mail arrived | Sent to your server. The server sends the alert through Expo's push service and Google Firebase Cloud Messaging (Apple Push Notification service on iPhone). The alert contains no message content. |
| App settings (theme, images) | To remember your choices | Kept on your phone. |
| Nothing: a plain request for the app's latest version number | To tell you when an update is out | Asked from GitHub (api.github.com), at most twice a day. GitHub sees the request's IP address, as any website does; no account, mail or device details are sent. |

Your OpenInbox server is run by you or by your organization, not by us. What it stores and for how long is up to whoever runs it; ask them, or see the OpenInbox documentation.

## What we don't do

- We don't collect, store, sell or share any personal data.
- We don't use analytics, advertising or tracking SDKs.
- Remote images in mail stay blocked until you choose to load them (unless you turn that on in Settings), so senders can't tell when you open a message.

## Deleting your data

- **On the phone:** Settings → Accounts → Remove account deletes the account, its key and its cached mail from the phone, and disconnects the phone from your server. Uninstalling the app deletes everything the app stored.
- **On your server:** your mail lives on your OpenInbox server; delete it there, or ask whoever runs it.

## Children

The app is not directed at children under 13.

## Changes

Changes to this policy are published in this file, with the date above. The history of every change is in this repository.

## Contact

Questions or problems: open an issue at https://github.com/devrkb21/openinbox-mobile/issues.
