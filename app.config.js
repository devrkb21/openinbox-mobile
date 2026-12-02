// Adds what differs per publisher to app.json: the Firebase file that new-mail notifications need
// on Android. It's read from ./google-services.json, or from the path in GOOGLE_SERVICES_JSON (an
// EAS file secret), and left out when there is none, so the app still builds without it.
const fs = require('fs');

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync('./google-services.json') ? './google-services.json' : null);
  if (file) config.android = { ...config.android, googleServicesFile: file };
  return config;
};
