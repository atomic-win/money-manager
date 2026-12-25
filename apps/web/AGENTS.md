# Web development guidance

Follow the root [AGENTS.md](../../AGENTS.md).
Use [react-vite](../../.agents/skills/react-vite/SKILL.md) for framework practices;
the [PLAN](PLAN.md) holds detailed workbook and UI requirements.

## Project rules

- Use the existing TanStack Router routes, shared components, and `@/` alias. Keep financial/date/storage logic in `src/lib/` and shared workbook/filter state in the dashboard flow.
- Preserve integer-paise arithmetic, calendar dates without timezone shifts, inclusive cutoffs, transfer accounting, and duplicate transactions. Reuse monthly/EMA helpers; round only for display.
- Keep account/category configuration user-maintained. Preserve account-scoped storage and the last successful workbook on failures; never silently drop invalid rows.
- Track only generic `src/config/*.example.json` templates. Never overwrite or force-add the ignored personal mappings.
- Browser Firebase usage is authentication-only; Firestore profiles belong to the backend. Keep `src/lib/api.ts` types/validation and consumer mocks aligned with the API. The API returns only the UUIDv7 `userId` as its identifier, never the Firebase UID.
- Profile preference types and runtime validation accept only `USD` / `INR` and `en-US` / `en-IN`. The API supports preference PATCH updates, but there is no preference editor UI yet.
- Preserve accessible names, keyboard navigation, responsive layout, and existing chart/filter semantics.

## Validation

- Add nearby Vitest cases using generated fixtures from `src/test/workbook.ts`, not real financial exports.
- From the repository root: `npm run test:web -- <test paths>`, `npm run typecheck`, and `npm run lint --workspace @money-manager/web`.
- For auth, persistence, routes, or browser interaction changes, use the targeted emulator-managed Playwright command in [README](README.md#setup-and-commands). Run `npm run build:web` for build-time configuration or bundling changes.
