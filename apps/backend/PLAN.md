# Backend plan

## Current status

The authenticated current-user endpoint, transactional Firestore profile creation,
and enum-validated preference updates are implemented. The API is independently
deployable from the web app.

## Agreed behavior

- `PATCH /api/users/me` accepts optional `preferredCurrency` (`USD`, `INR`) and `preferredLocale` (`en-US`, `en-IN`) enum values. Omitted fields remain unchanged; success returns 204 with no body. Empty updates and invalid fields return 400. Missing profiles return 404 and are never created by PATCH.
- Firebase Admin verifies bearer ID tokens before business handlers run.
- The preferences request struct belongs to the API layer only; core and infrastructure receive the authenticated UID string and individual currency/locale enum values, with zero values representing omitted fields. `Create` retains the full profile for initialization; `Get` needs only the UID.
- `GET /api/users/me` returns `id`, `email`, `name`, `preferredCurrency`, and `preferredLocale` as strings. Business APIs do not expose `HEAD`; `/healthz` retains it for health checks.
- `id` is the Firebase UID; there is no separate UUID and no first/last/full-name split.
- Profiles are stored in `users/{uid}`. First access creates a missing document with verified email/name, currency `USD`, and locale `en-US`.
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
- [x] Add optional currency/locale PATCH updates with 204 success, 400 validation errors, 404 for missing profiles, and atomic preservation of omitted fields.
- [x] Update frontend consumers, local scripts, browser setup, and deployment guidance.
- [x] Cover authenticated routing, contract shape, store failures, creation/persistence, and concurrency with tests.
- [x] Add human-focused README, project-specific agent guidance, and plan, with a reusable Go API skill in root `.agents/skills/`.

## Remaining scope

No additional endpoint or persistence feature is currently agreed. Editing identity fields,
name splitting, separate user IDs, and workbook storage are not implemented and
must not be inferred from this plan. Record newly agreed behavior here before
extending the API, and keep the [root plan](../../PLAN.md) consistent for cross-app work.
