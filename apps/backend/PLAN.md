# Backend plan

## Current status

The authenticated current-user endpoint, transactional Firestore profile creation,
enum-validated preference updates and account group APIs are implemented. The Go service shares
one Vercel deployment and HTTPS origin with the web app.
Local and pull request checks enforce Go formatting and whitespace with
`gofumpt` and `wsl_v5` alongside `go vet`.

## Agreed behavior

- `PATCH /api/users/me` accepts optional `preferredCurrency` (`USD`, `INR`) and `preferredLocale` (`en-US`, `en-IN`) enum values. Omitted fields remain unchanged; success returns 204 with no body. Empty updates and invalid fields return 400. Missing profiles return 404 and are never created by PATCH.
- Firebase Admin verifies bearer ID tokens before business handlers run.
- `Get` and `UpdatePreferences` take request context and the `userId` claim as `core.UserID`. The verifier supplies an empty placeholder when the claim is absent. The preferences request struct belongs to the API layer only; `UpdatePreferences` takes individual currency/locale enums, with zero values representing omitted fields.
- `GET /api/users/me` returns `userId`, `email`, `name`, `preferredCurrency`, and `preferredLocale` as strings. Business APIs do not expose `HEAD`; `/api/healthz` retains it for health checks.
- `core.UserID` is the immutable UUIDv7 generated at user creation. The verified Firebase UID travels only in request context to select the Firestore document; it is not a core field or API identifier.
- Account groups start empty in `users/{uid}/account-groups/{id}`, independent of the embedded `profile` map. Use document lookups by ID and transactional name and order queries without a separate metadata document. Account APIs are not implemented.
- [Account group APIs](README.md#account-groups) support list, get, append, atomic rename/move via PATCH, and deletion. Store UUIDv7 group IDs, trimmed case-insensitively unique names, unique variable-length decimal strings in [0, 1] and per-entry timestamps. Creation appends and divides each index by the smallest power of ten covering the highest index. PATCH and DELETE never change other groups. When accounts are implemented, reject deletion of referenced groups with 409.
- For a missing profile, the GET handler extracts email/name from the verified claims map returned by the verifier. `Create` generates a UUIDv7 and persists it alongside those values with currency `USD` and locale `en-US`, preserving sibling fields even when the containing user document already exists. Flat legacy profiles are not migrated.
- Each logical entry has `createdAt` and `updatedAt`; no timestamps are added to the containing user document. Profile creation sets both with Firestore server time. PATCH compares supplied values transactionally and refreshes only `updatedAt` when something changes; unchanged requests return 204 without writing. Reads do not modify timestamps. API responses remain unchanged.
- Existing profile values are authoritative on subsequent reads and are not overwritten from claims or defaults.
- Core exposes separate read-only `Get` and create-if-absent `Create` operations. The GET API orchestrates them and re-reads on a concurrent creation conflict. Creation uses a Firestore transaction and SDK retries; storage errors remain explicit rather than returning an unpersisted default profile.
- The old `/api/me` route is removed; its frontend callers use `/api/users/me`.
- Health checks remain public. Authenticated responses are not cached; exact-origin CORS remains in middleware.
- Local emulator configuration is rejected when running on Vercel.

## Completed milestones

- [x] Split HTTP, core contracts, and infrastructure into separate packages.
- [x] Apply shared Firebase authentication and CORS middleware.
- [x] Add the five-field current-user response and replace the old route.
- [x] Initialize and close the Firestore client through application wiring.
- [x] Persist new profiles and preserve existing preferences under concurrent access.
- [x] Embed profiles in user documents with per-entry creation/update timestamps and sibling-safe writes.
- [x] Add optional currency/locale PATCH updates with 204 success, 400 validation errors, 404 for missing profiles, and atomic preservation of omitted fields.
- [x] Update frontend consumers, local scripts, browser setup, and deployment guidance.
- [x] Cover authenticated routing, contract shape, store failures, creation/persistence, and concurrency with tests.
- [x] Add human-focused README, project-specific agent guidance, and plan, with a reusable Go API skill in root `.agents/skills/`.
- [x] Provide a minimal Bruno collection for health and current-user APIs without adding a documentation framework.

## Remaining scope

Future API resources include accounts, transactions, categories,
and category-tags; their detailed contracts are not yet specified or implemented.
Editing identity fields, name splitting, and workbook storage
remain outside the implemented scope. Record newly agreed behavior here before
extending the API, and keep the [root plan](../../PLAN.md) consistent for cross-app work.
