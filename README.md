# Money Manager Visualizer

React/Vite dashboard with required Firebase Google sign-in. Workbooks and filters
are still stored locally in the browser, separately for each Firebase UID. There
is no Go API or Firestore data integration yet. Signing out unmounts the dashboard
but preserves that account's saved data for its next login. Browser storage is not
encrypted; account namespacing is not protection against someone with access to
the browser's developer tools. Older anonymous data is left untouched and is not
automatically assigned to an account; re-import your workbook after signing in.

## Local Google login with the Auth emulator

1. Use Node.js 22+ and Java 21+, then install dependencies:

   ```sh
   npm install
   cp .env.example .env.local
   ```

2. Start all configured emulators (Auth, Firestore, and the Emulator UI) in one terminal:

   ```sh
   npm run emulators
   ```

   This uses the demo project `demo-money-manager`. No real Firebase project,
   Google OAuth configuration, or service-account credentials are needed.

3. Start the app in another terminal:

   ```sh
   npm run dev
   ```

4. Open the Vite URL, click **Continue with Google**, choose **Add new account**,
   enter a test email, and submit. The emulator popup simulates Google; it does
   not ask for a real Google password. Allow the popup if your browser blocks it.

5. View users at <http://127.0.0.1:4000/auth>. Reload to check session persistence;
   sign out and use a different account to see its separate, empty dashboard.

Auth listens on `127.0.0.1:9099` and the Emulator UI on `127.0.0.1:4000`.
Run the browser on the same machine as the emulators. Emulator users are ephemeral
unless you export/import them. To retain users between emulator runs:

```sh
npm run emulators -- --export-on-exit=.firebase/emulator-data
# On subsequent runs, after that export exists:
npm run emulators -- --import=.firebase/emulator-data --export-on-exit=.firebase/emulator-data
```

Use Ctrl+C to shut down cleanly and export. Keeping emulator users preserves their
UIDs, which lets the app find their existing local workbooks on later runs.

## Firestore emulator (for the future Go backend)

Firestore starts automatically with `npm run emulators`.

Firestore listens on `127.0.0.1:8080`. The included rules deny direct client access
because the intended data path is React -> Go -> Firestore. The frontend currently
uses Auth only and makes no Firestore or backend API requests.

When the Go backend is added, configure its Admin/Firestore SDKs with project ID
`demo-money-manager` and these environment variables (no URL scheme):

```sh
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
```

React will obtain a fresh Firebase ID token using `getFirebaseAuth().currentUser`
and `getIdToken()`, then send it as `Authorization: Bearer <token>` to Go. Go must
verify it, derive the UID, and enforce ownership before using the server Firestore
client, which bypasses Security Rules. Emulator environment variables and unsigned
emulator tokens must never be used in production.

## Real Google sign-in

Create a Firebase web app, enable Google in Authentication, and add your development
and deployment domains to Authentication's authorized domains. In `.env.local`,
set `VITE_USE_FIREBASE_EMULATOR=false` and fill in the four `VITE_FIREBASE_*` values
from the web app's configuration. Restart Vite. Set the same four values in your
deployment's build environment. Production builds never connect to the emulator.
These web configuration values are public; never add service-account keys to Vite.

## Checks

```sh
npm test
npm run lint
npm run build
npm run test:e2e
```

The end-to-end command starts/stops its own Auth emulator and uses the real mock
Google popup. Stop any manually running emulator first to avoid port conflicts.
Playwright requires its Chromium browser (`npx playwright install chromium`).
