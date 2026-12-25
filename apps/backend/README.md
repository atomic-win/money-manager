# Backend app

Go 1.26 and Gin serve a Firebase-authenticated API. Firebase Admin verifies ID
tokens; the Firestore server client stores user profiles. This is a separate Go
module, not an npm workspace.

## Setup and commands

Follow the root [local development guide](../../README.md#local-development).
From the repository root, run `npm run emulators`, then `npm run dev:backend` in
another terminal. The API listens on port 8081 by default.

From the repository root, run `npm run format:backend` to apply Go formatting
and whitespace fixes. Run `npm run lint:backend` to check without editing files.
These commands use Go to download and cache the pinned golangci-lint version
on first use; no global install is needed. The `backend-lint` pull request job
runs the same check, including `go vet`.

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

## Bruno collection

Open the [bruno](bruno) folder as a collection in Bruno and select the **Local**
environment. For account group requests, copy the returned `id` from Create
or List into the environment's `accountGroupId` variable before using an item request.
Set the secret `firebaseIdToken` environment variable to a Firebase ID token
without the `Bearer` prefix; health needs no token. Edit `baseUrl` for another API
origin, and remove either preference field from the PATCH body to update only one.

## Layers

| Path | Responsibility |
| --- | --- |
| `main.go` | Environment configuration, dependency wiring, HTTP server lifecycle |
| `apis/common.go` | Shared API helpers, including user ID extraction |
| `apis/router/` | Public health routes and authenticated `/api` route group |
| `apis/middleware/` | Bearer-token verification, request identity, CORS |
| `apis/users/` | Current-user request models, HTTP handlers, and response/error handling |
| `apis/account-groups/` | Account group routes, validation and HTTP responses |
| `core/` | Plain Go identity/user models and verifier/store contracts |
| `infra/` | Firebase Admin initialization, token verification, Firestore persistence |

## API contract

`GET /api/healthz` is public. `GET /api/users/me` requires
`Authorization: Bearer <Firebase ID token>`. Only `/api/healthz` supports `HEAD`;
`HEAD /api/users/me` returns 405 Method Not Allowed.

```json
{
  "userId": "01941f29-7c00-7abc-8def-0123456789ab",
  "email": "alice@example.com",
  "name": "Alice",
  "preferredCurrency": "USD",
  "preferredLocale": "en-US"
}
```

All fields are strings and are always included. Currency is an enum (`USD`, `INR`),
and locale is an enum (`en-US`, `en-IN`). The backend generates `userId` once
as a UUIDv7. Only Firestore uses the verified Firebase UID from request context
to select `users/{uid}`. Its `profile` map stores all fields plus audit timestamps. Profiles
without a valid `userId` are rejected, not migrated. Missing profiles are created
in a Firestore transaction using verified email/name and default preferences.
Existing profiles are returned without refreshing or overwriting their fields from token claims.
Absent email/name claims initialize empty strings.

### Firestore layout

```text
users/{uid} (document)
  profile (map)
    userId (UUIDv7 string)
    email
    name
    preferredCurrency
    preferredLocale
    createdAt (Timestamp)
    updatedAt (Timestamp)
users/{uid}/account-groups/{id} (document)
  id (UUIDv7 string matching the document ID)
  name
  nameKey (case-insensitive lookup key)
  order (decimal string in [0, 1], no trailing fractional zeros)
  createdAt (Timestamp)
  updatedAt (Timestamp)
```

Each logical entry has its own `createdAt` and `updatedAt`, not the containing user
document. Profile creation sets both to server time; preference changes preserve
`createdAt` and refresh `updatedAt`. Reads and unchanged updates leave both unchanged. Timestamps are
storage metadata and are not included in the API response.

Each group uses Firestore server timestamps. Listing orders documents by `order`;
individual reads use the document ID. Creates and updates query the group
collection inside the write transaction to enforce unique names and orders.
Listing and creation sort full decimal values in memory. For order strings of
1,500 bytes or more, uniqueness checks compare the full stored values because
Firestore truncates indexed strings. Creation updates only groups whose order changes.
Group operations do not read or migrate the former embedded array.
Existing flat profiles are not
migrated or read as profiles; GET initializes a fresh nested profile from identity
and defaults without deleting the old fields.

The API first calls read-only `Get` with the verified context. Only if the profile is
missing does the handler extract email and name from the
verified token claims for `Create`. The store generates the UUIDv7 once before
starting the transaction. If another request creates
the document first, the handler reads that existing profile instead of overwriting it.

Missing/invalid credentials return 401. Authentication service failures and profile
storage failures return 503 with generic client messages and server-side logs.
Authenticated route responses use `Cache-Control: no-store`. The former `/api/me`
route is removed.

### Update preferences

`PATCH /api/users/me` uses the same bearer authentication and accepts a JSON body
with one or both preference fields:

```json
{
  "preferredCurrency": "INR",
  "preferredLocale": "en-IN"
}
```

Success returns **204 No Content**. If all supplied preferences already match, the
request succeeds without writing or changing `updatedAt`. Otherwise, only changed
preferences are written. Omitted fields and all other profile data stay unchanged.
Values are case-sensitive; empty updates, nulls, unsupported values,
unknown fields, and malformed JSON return **400 Bad Request**. A missing `profile`
map returns **404 Not Found**, even when the user document exists; PATCH never creates it. GET retains its
auto-create behavior. Updates are atomic, so concurrent changes to different
preferences do not overwrite each other. Browser preflight permits `PATCH` and
the `Authorization` and `Content-Type` headers.

### Account groups

Use the same bearer token for all routes. Groups start empty and do not require
or create a profile. Each response group contains only `id` (UUIDv7),
`name` and `order` (a decimal string without zero-padding).

| Request | JSON body | Success |
| --- | --- | --- |
| `GET /api/account-groups` | None | 200 ordered array, initially `[]` |
| `POST /api/account-groups` | `{"name":"Savings"}` | 201 appended group |
| `GET /api/account-groups/:accountGroupId` | None | 200 group |
| `PATCH /api/account-groups/:accountGroupId` | `{"name":"Banks","order":"0.75"}` (either or both) | 204 |
| `DELETE /api/account-groups/:accountGroupId` | None | 204 |

Names are trimmed, nonempty and unique per user ignoring case. Creation appends
the new group and redistributes orders in the existing sequence. Divide each
zero-based index by the smallest power of ten at least as large as the highest
index. One group gets `"0"`; two get `"0"`, `"1"`; three get `"0"`, `"0.1"`,
`"0.2"`. Refresh the list after creating a group.

PATCH accepts decimal strings or JSON numbers from 0 through 1 inclusive,
including exponent notation. Responses and Firestore use unpadded decimal
strings: `7.5e-1` and `"0.7500"` both become `"0.75"`. A null field is treated
as omitted; at least one non-null field is required.
Name and order change atomically. PATCH and DELETE never renumber other groups
or change their timestamps. No-op updates skip the write.

Invalid IDs, names, orders or request bodies return 400. Missing groups
return 404. Duplicate names or orders return 409. Storage failures return 503.
Deletion does not check account references or modify sibling fields.

## Configuration and deployment

`FIREBASE_PROJECT_ID` is required. Outside Vercel, set `ALLOWED_ORIGINS` to
comma-separated exact browser origins for local cross-origin requests.
On Vercel, the API shares the web origin and ignores that list. Use server-side
`FIREBASE_SERVICE_ACCOUNT_JSON` or Application Default Credentials in production.
`PORT` defaults to 8081. Local scripts set `FIREBASE_AUTH_EMULATOR_HOST` and
`FIRESTORE_EMULATOR_HOST`; neither is allowed on Vercel.

Create the default Firestore database and grant the backend identity the required
read/create/update permissions and permission to delete account group documents.
The Admin SDK bypasses browser security rules, so all
user access must use the authenticated UID. Root Firestore rules deny direct
browser access. See the root [deployment guide](../../README.md#deploy-to-vercel)
for the shared Vercel project and environment variables.

## Further reading

Agreed API behavior and implementation status are in [PLAN.md](PLAN.md).
Project-specific instructions for coding agents are in [AGENTS.md](AGENTS.md).
