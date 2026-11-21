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

   The app checks the server (`GET /api/health`) and sends the code, with the phone's name (say "Pixel 8"), to `POST /api/v1/devices/pair`.
3. **Computer:** OpenInbox asks **"Pixel 8 wants to connect to your account. Allow?"**. Click **Allow**.
4. **Phone:** the app receives its device token and opens your mail.

Why the extra **Allow** on the computer: a QR code on a screen can be photographed. With the approval step, a copy of the code is useless unless you also click Allow for that device, by name.

**Typing instead of scanning:** enter the server address and the short code (`ABCD-EFGH`) shown under the QR code. The same approval follows.

### Rules on the server

- **One use, short-lived:** a pairing code works once, for 5 minutes. Only its hash is stored.
- **Limits:** attempts are rate-limited per address. The short code allows a handful of tries before it expires.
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

## Server endpoints this needs

Proposed in [sums001/OpenInbox#49](https://github.com/sums001/OpenInbox/issues/49); names may change with the maintainers' review.

| Endpoint | Who calls it | Purpose |
| --- | --- | --- |
| `POST /api/account/devices/pairing` | Web app (signed in) | Create a pairing: QR content, short code, expiry. |
| `GET /api/account/devices/pairing/{id}` | Web app | Poll for a phone waiting for approval. |
| `POST /api/account/devices/pairing/{id}/approve` | Web app | Allow or deny the phone. |
| `POST /api/v1/devices/pair` | App | Claim a pairing with the scanned or typed code. |
| `GET /api/v1/devices/pair/{id}` | App | Poll until approved; returns the device token once. |
| `GET /connect` | Phone browser | Sign-in and approval page for the browser flow. |
| `POST /api/v1/devices/token` | App | Exchange the browser flow's one-time code (with the PKCE verifier) for a device token. |
| `GET /api/account/devices`, `DELETE /api/account/devices/{id}` | Web app | List and revoke devices. |
