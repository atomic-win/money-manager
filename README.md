# Money Manager

A Vite web app and Go API deploy together on Vercel. The offline Android app builds separately with EAS.

```text
apps/web/         React + Vite dashboard and browser tests
apps/mobile/      Expo + React Native Android app
apps/backend/     Gin backend with Firebase ID token verification
firebase.json     Shared local Auth, Firestore, and Emulator UI configuration
firestore.rules  Denies direct browser access to Firestore
```

## Documentation

| Scope | Setup and behavior | Agent guidance | Plan and status |
| --- | --- | --- | --- |
| Repository | [README.md](README.md) | [AGENTS.md](AGENTS.md) | [PLAN.md](PLAN.md) |
| Web | [README.md](apps/web/README.md) | [AGENTS.md](apps/web/AGENTS.md) | [PLAN.md](apps/web/PLAN.md) |
| Mobile | [README.md](apps/mobile/README.md) | [AGENTS.md](apps/mobile/AGENTS.md) | [PLAN.md](apps/mobile/PLAN.md) |
| Backend | [README.md](apps/backend/README.md) | [AGENTS.md](apps/backend/AGENTS.md) | [PLAN.md](apps/backend/PLAN.md) |

READMEs cover setup and usage; plans describe requirements and implementation
status. Project-specific agent instructions live in `AGENTS.md` files, while
`.agents/skills/` contains reusable development workflows for other projects too.

## Architecture and behavior

The backend is organized into `apis/` (Gin routes and HTTP handlers),
`core/` (user models, token-verification and user-store contracts), and `infra/` (Firebase
Admin SDK initialization, token verification, and Firestore user storage). `main.go` wires these together
and starts the HTTP server. `core` has no Gin or Firebase dependencies.

Cross-cutting HTTP concerns live in `apis/middleware/`: CORS runs globally and
handles preflight before authentication; auth runs on the protected `/api` group.
Register all business API routes on that group so authentication is inherited.
Handlers read the verified profile from the request context rather than parsing
tokens themselves. `/api/healthz` remains public for readiness checks.

Google login is required. **Test API connection** calls `GET /api/users/me` with a
Firebase ID token; Go verifies it and returns
`{ userId, email, name, preferredCurrency, preferredLocale }`. All fields are strings;
`userId` is a UUIDv7 generated once by the backend.
Profiles are stored as a `profile` map inside the
Firestore document `users/{uid}`, with per-profile `createdAt` and `updatedAt`
timestamps that are not included in the API response. The backend also exposes
[account group APIs](apps/backend/README.md#account-groups) backed by an independent
`account-groups` subcollection under the same user path. Flat legacy profiles
are not migrated. See the [storage layout](apps/backend/README.md#firestore-layout).
A missing profile is created from verified email/name claims with `USD` and
`en-US` preferences; existing profiles are returned without being overwritten.
`PATCH /api/users/me` optionally updates currency (`USD`, `INR`) and/or locale
(`en-US`, `en-IN`), returning 204. Unchanged values skip the write and preserve timestamps.
Invalid/empty updates return 400; missing profiles
return 404 and are not created by PATCH. See the [API guide](apps/backend/README.md#update-preferences).
Missing/invalid tokens receive HTTP 401; profile-storage failures receive HTTP 503.
`GET /api/healthz` is public. The former `/api/me` route is no longer available.

Workbooks and filters remain in browser storage, separately for each Firebase UID.
Signing out clears the displayed dashboard and API result, but preserves saved
workbooks for the next login. Browser storage is not encrypted; namespacing does
not prevent access through developer tools. Older anonymous workbooks are left
untouched; re-import them after login. Editable account/category configuration is
under `apps/web/src/config/`. Personal mappings are Git-ignored; fresh builds use
generic examples. [Vite bundles the active mappings](apps/web/README.md#behavior-and-integration) into browser JavaScript.

## Local development

Prerequisites: Node.js 22+, Go 1.26+, and Java 21+ (for Firestore).
Run these commands from the repository root.

1. Install dependencies and configure the web app:

   ```sh
   npm install
   cd apps/backend && go mod download && cd ../..
   cp apps/web/.env.example apps/web/.env.local
   ```

   Do not overwrite an existing `.env.local`. Environment files belong in
   `apps/web`, not the repository root. Emulator mode defaults the API origin to
   `http://127.0.0.1:8081`; `VITE_API_BASE_URL` can override it.

2. Start all Firebase emulators:

   ```sh
   npm run emulators
   ```

3. In another terminal, start Go with the local demo project and Auth/Firestore emulators:

   ```sh
   npm run dev:backend
   ```

4. In a third terminal, start the web app:

   ```sh
   npm run dev
   ```

5. Open `http://localhost:5173`, click **Continue with Google**, choose **Add new
   account**, and enter a test email. Click **Test API connection** to display the
   UUIDv7 returned by Go. The Google login is simulated; no real Google password,
   Firebase project, or service-account credentials are needed.

| Service | Local address |
| --- | --- |
| Web | `http://localhost:5173` |
| Go API | `http://127.0.0.1:8081` |
| Auth emulator | `127.0.0.1:9099` |
| Firestore emulator | `127.0.0.1:8080` |
| Emulator UI | `http://127.0.0.1:4000` |

Use the same machine for the browser and emulators. The API allows web origins
`http://localhost:5173` and `http://127.0.0.1:5173` in local development. If you
change the web port, update `ALLOWED_ORIGINS` when starting Go.

`npm run emulators` automatically restores Auth users and Firestore data from
`.firebase/emulator-data` and exports them there on shutdown. This preserves user
UIDs and access to the same locally saved workbooks. The directory is Git-ignored.
On the first run, it is created empty; Firebase warns that no import metadata was
found and starts with fresh data.

Use Ctrl+C for a clean shutdown and export. Persistence is snapshot-based: a crash
or forced termination may lose changes since the last export. End-to-end tests
remain ephemeral and do not load or overwrite this development data.

## Deploy to Vercel

Only pushes to `main` trigger automatic Vercel deployments. Other branches and
pull requests do not get automatic previews. Manual deployments remain available.

1. In [Vercel](https://vercel.com/new), import the GitHub repository **once**.
   Leave Root Directory at the repository root (`./`), not either app folder.
   Leave project-wide build, install, and output overrides unset. The root
   [vercel.json](vercel.json) defines the two [Services](https://vercel.com/docs/services).
2. Set the Firebase variables below in the same project and deploy. Services share
   project variables; only public browser configuration may use the `VITE_` prefix.
3. Add the deployed hostname to Firebase Authentication's authorized domains.
   Check `/api/healthz` for JSON, reload `/expenses` directly, then sign in and use
   **Test API connection**. An unauthenticated `/api/users/me` should return 401.

The Go service in `apps/backend` receives `/api/*` with paths intact
and listens on Vercel's `PORT`. The Vite service in `apps/web` handles other paths,
including the SPA fallback. Both services build separately but share a domain,
deployment, and rollback. Neither `VITE_API_BASE_URL` nor `ALLOWED_ORIGINS` is
needed on Vercel. Keep Vercel's system environment variables enabled.

### API environment variables

Set these for the Go service. Mark the service account JSON as sensitive.

| Variable | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Your real Firebase project ID |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Complete service-account JSON stored as a sensitive server environment variable, unless using Application Default Credentials |

The Go SDK also supports Application Default Credentials when
`FIREBASE_SERVICE_ACCOUNT_JSON` is absent. No credentials are required for the
local emulators. Do not commit credentials or prefix them with `VITE_`.
Do not set `FIREBASE_AUTH_EMULATOR_HOST` or `FIRESTORE_EMULATOR_HOST` on Vercel.
The API refuses startup on Vercel if either emulator is configured.

Choose an API region close to your Firestore database in Vercel settings.
The service is a request/response API; it does not depend on persistent processes,
local files, or background goroutines.

### Web environment variables

Create a Firebase web app in the same Firebase project, enable Google sign-in,
and set these public values before building:

```dotenv
VITE_USE_FIREBASE_EMULATOR=false
VITE_FIREBASE_API_KEY=your-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_APP_ID=your-web-app-id
```

Firebase web configuration is public. Production builds never use the emulator.
Production builds call relative `/api/...` paths. Redeploy after changing build-time
variables. Use `npm run dev:backend` only for emulators;
for real Firebase locally, set server variables yourself and run `go run .` inside
`apps/backend`.

Each manual preview uses its own deployment's API. For preview sign-in, authorize the
intended preview hostname in Firebase. Use separate Firebase credentials for
trusted previews rather than exposing production credentials to preview builds.

### Firestore

Firestore starts with `npm run emulators`. `npm run dev:backend` connects the Go
user store using project ID `demo-money-manager` and
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`. In production, create the default Firestore
database and grant the backend identity permission to read, create, and update
user data and delete account group documents.
The server SDK bypasses Firestore Security Rules, so use the verified UID to
enforce ownership in every handler. Direct browser access remains denied.

## Checks

```sh
npm test            # Web unit tests and Go tests
npm run test:mobile # Android app unit tests
npm run lint:mobile
npm run typecheck:mobile
npm run lint       # Web and backend lint, including go vet
npm run lint:backend   # Check Go formatting, whitespace and go vet
npm run format:backend # Apply Go formatting and whitespace fixes
npm run build      # Web production build and Go binary
npm run test:e2e    # Auth/Firestore emulators + web + Go + Playwright
```

The end-to-end command starts/stops its own Auth and Firestore emulators, web server
(4177), and Go API (8181). Stop manually running emulators first to avoid port conflicts.
To include the Go user-store integration tests with an existing local emulator, run
`cd apps/backend && FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 go test ./...`.
If Playwright's browser is missing, run `npx playwright install chromium`.
Individual commands are `npm run test:web`, `npm run test:backend`,
`npm run build:web`, and `npm run build:backend`. Go output is ignored at
`apps/backend/bin/server`; the Vercel Go build uses its own default output.

## License

Copyright (c) 2026 Manvendra. All rights reserved. See [LICENSE](LICENSE).
