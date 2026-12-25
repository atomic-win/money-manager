# Repository plan

## Current status

The repository contains separately built web and Go services. The workbook
dashboard, Firebase login, and Firestore-backed current-user endpoint are implemented.

## Agreed architecture

- `apps/mobile`: offline Android app with on-device storage, independent of Firebase and the Go API.
- `apps/web`: authenticated, browser-local workbook analysis with shared date filters, EMA, charts, and expense drill-downs.
- `apps/backend`: Gin HTTP routes, Firebase ID-token verification, and Firestore user-profile storage.
- `GET /api/users/me` returns string fields `userId`, `email`, `name`, `preferredCurrency`, and `preferredLocale`. `userId` is the immutable UUIDv7 generated at profile creation.
- All Firestore data belongs under the authenticated user's `users/{uid}` path. Profiles live in its `profile` map; [account groups](apps/backend/README.md#account-groups) start empty in the independent `account-groups` subcollection. Missing profiles are initialized by the current-user GET with verified email/name and `USD` / `en-US`; sibling data and existing profiles are preserved. No legacy migration is included.
- Every logical entry has `createdAt` and `updatedAt`, not the containing user document. Profile timestamps use server time and remain storage-only; actual changes preserve `createdAt` and refresh `updatedAt`. Unchanged preference updates return 204 without writing or changing timestamps.
- `PATCH /api/users/me` updates optional currency (`USD`, `INR`) and locale (`en-US`, `en-IN`) enums without changing omitted fields. Success is 204; invalid/empty updates are 400; missing profiles are 404 and are never created by PATCH.
- Workbook amounts remain INR-based. Profile preferences do not currently change workbook calculations or formatting.
- Shared Auth/Firestore emulators support local development. One root Vercel Services project routes `/api/*` to Go and other paths to Vite. Only `main` deploys automatically. Production and manual previews use same-origin API requests.

## Completed milestones

- [x] Implement workbook import, financial summaries, filters, EMA, charts, and full expense drill-downs.
- [x] Add Google/Firebase authentication and isolate browser data by Firebase UID.
- [x] Separate the Go API into HTTP, core, and infrastructure layers.
- [x] Replace `/api/me` with `/api/users/me` and update frontend consumers.
- [x] Persist user profiles in Firestore with concurrency-safe automatic creation.
- [x] Add an embedded profile map and per-entry audit timestamps within the user-scoped document.
- [x] Add enum-validated preference PATCH updates for existing profiles and align the web profile contract.
- [x] Provide human-focused READMEs, project-specific AGENTS instructions, and plans at root/app levels, with portable workflows in root `.agents/skills/`.

## App plans

- [Web plan](apps/web/PLAN.md): detailed workbook requirements, calculation rules, UI behavior, and implementation history, preserved from the former root `plan.md`.
- [Backend plan](apps/backend/PLAN.md): identity, profile storage, endpoint behavior, and implementation status.
- [Mobile plan](apps/mobile/PLAN.md): Android requirements, implementation history, and APK delivery.

## Remaining scope

No additional feature is currently agreed. Record new work in the owning app's
plan before implementation; update this plan when it affects both apps or shared
architecture. Deployment provisioning and environment configuration remain manual
operator steps described in the [README](README.md), not completed deployments.
