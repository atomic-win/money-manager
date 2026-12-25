# Backend development guidance

Follow the root [AGENTS.md](../../AGENTS.md).
Use [go-api](../../.agents/skills/go-api/SKILL.md) for framework practices;
the [PLAN](PLAN.md) holds agreed endpoint and persistence behavior.
For Firestore changes, also use [firestore-data](../../.agents/skills/firestore-data/SKILL.md).
For handler and persistence tests, use [go-api-testing](../../.agents/skills/go-api-testing/SKILL.md).

## Project rules

- Wire dependencies in `main.go`, HTTP in `apis/`, plain models/contracts in `core/`, and Firebase/Firestore in `infra/`. No Gin or Firebase SDK imports in core; use narrow verifier/store interfaces.
- The preferences request model lives in `apis/users/update.go`. Pass context and the `userId` claim as `core.UserID` to `Get` and `UpdatePreferences`. The verifier defaults missing IDs to an empty string. `UpdatePreferences` also takes `core.Currency` and `core.Locale`; empty enum values mean omitted fields.
- Use `core.UserID` only for the application UUIDv7. Keep Firebase UID out of core models, method arguments, and API responses.
- Separate logical steps with one blank line in Go code and tests. Keep related statements and assignment/error-check pairs together. Write multiline struct literals with one field per line; review this manually because `gofumpt` aligns fields but does not always split them.
- Register business routes on authenticated `/api`. Keep health public and CORS preflight before auth. Only `/api/healthz` supports `HEAD`, not normal APIs.
- The verifier puts only the Firebase UID in request context and returns verified claims separately. Propagate that context to storage to select `users/{uid}`. Never use query/body IDs. Preserve Firestore transaction retries.
- On a missing user, the GET handler passes context and verified email/name to `Create`. Persistence generates the UUIDv7 before the transaction. Do not pass raw claims to persistence.
- `GET /api/users/me` returns string `userId`, `email`, `name`, `preferredCurrency`, and `preferredLocale`. `userId` is a backend-generated UUIDv7 (`core.UserID`) stored once at creation. Profiles are embedded maps at the `profile` field of `users/{uid}`, not subcollection documents. New profiles use verified email/name and `USD` / `en-US`; never overwrite existing profiles during creation.
- Initialize `profile.createdAt` and `profile.updatedAt` with Firestore server timestamps; preserve creation time and refresh update time only when PATCH changes a preference. Compare supplied values inside the transaction; unchanged requests return 204 without a write. Keep timestamps out of the API response. Merge profile creation and use dotted update paths to preserve sibling data.
- A missing profile field is `ErrUserNotFound` even if the user document exists. Check its existence transactionally before PATCH so updates cannot create it. Flat legacy profile fields are neither read nor migrated; GET initializes a fresh nested profile without deleting sibling fields.
- Keep `Get` and `Create` separate in the core store interface. The GET handler creates only after `ErrUserNotFound` and re-reads on `ErrUserAlreadyExists`; infrastructure `Get` must never write.
- `PATCH /api/users/me` updates only supplied preferences and returns 204. Use `core.Currency` (`USD`, `INR`) and `core.Locale` (`en-US`, `en-IN`) enums. Reject empty/invalid updates with 400; return 404 for missing documents without creating them. Preserve omitted fields and unrelated data with atomic field updates.
- Keep JSON/Firestore tags and frontend contracts aligned. Preserve no-store headers, existing authentication/CORS behavior, and generic client errors with internal server logging.
- Reuse existing environment configuration and Firebase initialization. Never enable Auth or Firestore emulators on Vercel.
- Store [account groups](README.md#account-groups) at `users/{uid}/account-groups/{id}`, independently of profile creation. Query names and orders inside the write transaction without a separate metadata document. Keep names and orders unique. Use `decimal.Decimal` in core and canonical unpadded strings in [0, 1] at JSON and Firestore boundaries. Redistribute orders only on creation; use server timestamps only for changed groups. Run `TestAccountGroups` with the Firestore emulator.

## Validation

- Keep the requests in `bruno/` aligned with API changes; token values stay in Bruno's secret environment storage.
- Handler tests live in `apis/users/` and `apis/account-groups/`, with shared stubs in each package's `common_test.go`. Route/auth tests stay in `apis/router/router_test.go`; startup tests in `main_test.go`.
- From the repository root, use `npm run format:backend` for fixes and `npm run lint:backend` to check `gofumpt`, `wsl_v5` and `go vet`. From this Go module, run focused `go test` selectors and `go build ./...`.
- For storage changes, use the [Firestore emulator checks](README.md#setup-and-commands). Use unique documents and clean up only test-owned data; a skipped integration test does not validate persistence.
