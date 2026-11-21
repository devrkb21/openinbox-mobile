# Connecting a phone

There are two ways to connect the app to an OpenInbox server. Both end the same way: the server issues a **device token** to this phone, which the app keeps in the phone's secure storage and sends as `Authorization: Bearer …` with every request to the Inbox API.

- The app never sees or stores your password. Two-factor authentication applies as usual, because both ways start from a normal OpenInbox sign-in.
- Every connected phone shows in **Settings → Devices** in OpenInbox, with its name, platform and when it was last used. Removing it there revokes its token at once.

## 1. Scan a QR code (computer + phone)

For when you are already signed in to OpenInbox on a computer.

1. **Computer:** in OpenInbox, open **Settings → Devices → Connect a phone**. OpenInbox shows a QR code, valid for 5 minutes, and a short code under it for typing by hand.
2. **Phone:** in the app, tap **Scan QR code** and point the camera at it. The QR code holds the server's address and a one-time pairing code:

   ```
   openinbox://pair?v=1&server=https%3A%2F%2Fmail.example.com&code=<one-time code>
   ```

   The app sends the code, with the phone's name (say "Pixel 8") and platform, to `POST /api/devices/pair`. It gets back a secret to ask with, and learns nothing about the account yet.
3. **Computer:** OpenInbox asks **"Pixel 8 (Android) wants to connect. Allow?"**. Click **Allow** (or **Deny**).
4. **Phone:** the app, which has been asking `POST /api/devices/pair/{id}` every 2 seconds, receives its device token once and opens your mail.

The phone's camera app works too: the `openinbox://pair` link opens the app straight on the pairing screen.

Why the extra **Allow** on the computer: a QR code on a screen can be photographed. With the approval step, a copy of the code is useless unless you also click Allow for that device, by name.

**Typing instead of scanning:** enter the server address and the short code (`ABCD-EFGH`) shown under the QR code. The same approval follows.

### Rules on the server

- **One use, short-lived:** a pairing code works once, for 5 minutes. Only hashes of the codes and of the phone's secret are stored; the device token waits encrypted until the phone collects it, then the pairing is deleted.
- **Limits:** wrong codes are rate-limited per address (10 per 15 minutes). A new code replaces the one before. At most 20 phones per account.
- **Visible only to you:** the QR code is shown only to the signed-in user. The device it creates belongs to that user and gets the same access as the web app.
- **HTTPS only:** the server address must use HTTPS.

## 2. Sign in through the browser (phone only)

For when you only have the phone.

1. In the app, enter your server's address (`mail.example.com`) and tap **Sign in**.
2. The app opens your server's own sign-in page in the phone's browser (Chrome Custom Tabs on Android, `ASWebAuthenticationSession` on iOS). Sign in as usual, with your password and second factor.
3. OpenInbox asks **"Allow OpenInbox Mobile on Pixel 8 to use your account?"**. Tap **Allow**.
4. The browser returns to the app with a one-time code. The app exchanges it for its device token.

This is the OAuth 2.0 authorization code flow for native apps:
- **Return to the app:** through the `openinbox://auth` redirect ([RFC 8252](https://www.rfc-editor.org/rfc/rfc8252)).
- **PKCE** ([RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)): a code caught on its way back to the app can't be used without the secret the app started with.

## Server endpoints

Tracked in [sums001/OpenInbox#49](https://github.com/sums001/OpenInbox/issues/49). QR pairing is in [sums001/OpenInbox#53](https://github.com/sums001/OpenInbox/pull/53); names may still change in review. The browser flow is not built yet.

| Endpoint | Who calls it | Purpose |
| --- | --- | --- |
| `POST /api/account/devices/pairing` | Web app (signed in) | Create a pairing: `{ id, url, shortCode, expiresAt }`, where `url` is the QR content. |
| `GET /api/account/devices/pairing/{id}` | Web app | Poll: `waiting`, `claimed` (with the phone's name and platform), `approved`, `denied` or `expired`. |
| `POST /api/account/devices/pairing/{id}` | Web app | Allow or deny the phone: `{ "allow": true }`. |
| `POST /api/devices/pair` | App | Claim a pairing: `{ code }` or `{ shortCode }`, plus `name` and `platform`. Returns `{ id, secret, expiresAt }`. |
| `POST /api/devices/pair/{id}` | App | Ask with `{ secret }`: `waiting`, then `approved` with the token and user once, or `denied` / `expired`. |
| `GET /api/account/devices`, `DELETE /api/account/devices/{id}` | Web app | List and remove phones. |
| `GET /connect` | Phone browser | Planned: sign-in and approval page for the browser flow. |
| `POST /api/v1/devices/token` | App | Planned: exchange the browser flow's one-time code (with the PKCE verifier) for a device token. |

The app's endpoints take no cookie and allow any origin (CORS), like the Inbox API, so the web build of the app can use them too.
