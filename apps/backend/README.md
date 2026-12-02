# Backend app

Go 1.26 and Gin serve a Firebase-authenticated API. Firebase Admin verifies ID
tokens; the Firestore server client stores user profiles. This is a separate Go
module, not an npm workspace.

## Setup and commands

Follow the root [local development guide](../../README.md#local-development).
From the repository root, run `npm run emulators`, then `npm run dev:backend` in
another terminal. The API listens on port 8081 by default.

From `apps/backend`:

```sh
go test ./...
go vet ./...
go build ./...
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 go test -race ./...
```

The last command requires a running Firestore emulator and includes persistence
and concurrency integration tests. Without `FIRESTORE_EMULATOR_HOST`, those tests
skip. For an ephemeral emulator-managed run, use this from the repository root:

```sh
npx firebase emulators:exec --only firestore --project demo-money-manager "npm run test:backend"
```

## Layers

| Path | Responsibility |
| --- | --- |
| `main.go` | Environment configuration, dependency wiring, HTTP server lifecycle |
| `apis/router.go` | Public health routes and authenticated `/api` route group |
| `apis/middleware/` | Bearer-token verification, request identity, CORS |
| `apis/users/` | Current-user HTTP handler and response/error handling |
| `core/` | Plain Go identity/user models and verifier/store contracts |
| `infra/` | Firebase Admin initialization, token verification, Firestore persistence |

## API contract

`GET /healthz` is public. `GET /api/users/me` requires
`Authorization: Bearer <Firebase ID token>`. Only `/healthz` supports `HEAD`;
`HEAD /api/users/me` returns 405 Method Not Allowed.

```json
{
  "id": "firebase-uid",
  "email": "alice@example.com",
  "name": "Alice",
  "preferredCurrency": "USD",
  "preferredLocale": "en-US"
}
```

All fields are strings and are always included. `id` comes from the verified
Firebase UID. The document path is `users/{uid}`; the document stores the other
four fields, not a separate ID. Missing documents are created in a Firestore
transaction using verified email/name and default preferences. Existing documents
are returned without refreshing or overwriting their fields from token claims.
Absent email/name claims initialize empty strings.

Missing/invalid credentials return 401. Authentication service failures and profile
storage failures return 503 with generic client messages and server-side logs.
Authenticated route responses use `Cache-Control: no-store`. The former `/api/me`
route is removed. No profile-update endpoint is currently implemented.

## Configuration and deployment

`FIREBASE_PROJECT_ID` and `ALLOWED_ORIGINS` are required. Use server-side
`FIREBASE_SERVICE_ACCOUNT_JSON` or Application Default Credentials in production.
`PORT` defaults to 8081. Local scripts set `FIREBASE_AUTH_EMULATOR_HOST` and
`FIRESTORE_EMULATOR_HOST`; neither is allowed on Vercel.

Create the default Firestore database and grant the backend identity the required
read/create permissions. The Admin SDK bypasses browser security rules, so all
user access must use the authenticated UID. Root Firestore rules deny direct
browser access. See the root [deployment guide](../../README.md#deploy-to-vercel)
for the separate API project and environment variables.

## Maintenance

Read [AGENTS.md](AGENTS.md), [PLAN.md](PLAN.md), and the
[backend-api skill](../../.agents/skills/backend-api/SKILL.md) before editing. Keep them aligned
with changes to routes, persistence, configuration, and workflows.
