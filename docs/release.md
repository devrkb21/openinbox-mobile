# Releasing to Google Play

How to build OpenInbox Mobile and publish it on Google Play. The store text, graphics and form answers are in [`store/`](../store/listing.md); the privacy policy is [`PRIVACY.md`](../PRIVACY.md).

## Once: accounts and keys

1. **Expo account** (free), for building in the cloud and for the push service.

   ```sh
   npx eas-cli login
   npx eas-cli init          # creates the project and writes extra.eas.projectId into app.json
   ```

   Commit the `projectId` that `eas init` adds to `app.json`: notifications need it.

2. **Firebase project** (free), which Android needs to deliver notifications.
   - In the [Firebase console](https://console.firebase.google.com), create a project and add an Android app with the package name `com.czbd.openinbox`.
   - Download `google-services.json` into the repository's root. It's in `.gitignore`: each publisher has their own. `app.config.js` picks it up.
   - For cloud builds, upload it as a file secret so the build can read it:

     ```sh
     npx eas-cli env:set --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production --environment preview --visibility secret
     ```

   - Give Expo the key it sends notifications with: in Firebase, Project settings → Service accounts → Generate new private key. Then upload that file on expo.dev: the project → Credentials → the Android app → FCM V1 service account key → Add a service account key. (`npx eas-cli credentials` does the same from a terminal.) Keep the key file out of the repository, and delete it once it's uploaded.

3. **Google Play developer account** ($25 once), with the app created in Play Console as `com.czbd.openinbox`.

## Every release

1. Raise `version` in `app.json` and `package.json`, and `android.versionCode` in `app.json` by one. Google Play refuses a version code it has seen.
2. Check the code:

   ```sh
   npm run typecheck && npm run lint && npm test
   ```

3. Build:

   ```sh
   npx eas-cli build --platform android --profile preview      # an APK to install and try on a phone
   npx eas-cli build --platform android --profile production   # the app bundle (.aab) for Google Play
   ```

   The first production build asks to create the upload keystore; let EAS create and keep it. Losing that key means asking Google to reset it.

4. Try the preview APK on a real phone before uploading: connect by QR code, read and send, turn on notifications and send yourself a message.
5. Tag the version on GitHub as a release named `v<version>` (for example `v1.0.1`) once it's live in the store: installed apps check the latest release to tell people an update is out.
6. Upload the `.aab`: in Play Console, or with `npx eas-cli submit --platform android --profile production` (needs a Play service account key; the first upload of a new app must be done by hand in Play Console).

## The first time in Play Console

- **Store listing:** text and graphics from [`store/`](../store/listing.md), plus at least two phone screenshots.
- **App content:** privacy policy link, Data safety, content rating and target audience, with the answers in `store/listing.md`.
- **Testing first:** start with the Internal testing track, install it from Play on your own phone, then promote the release to Production.
