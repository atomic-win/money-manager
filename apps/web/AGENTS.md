# Web development guidance

Read the root [AGENTS.md](../../AGENTS.md), this app's [README.md](README.md), and
[PLAN.md](PLAN.md). For frontend changes, read the
[web-feature skill](../../.agents/skills/web-feature/SKILL.md).

## Boundaries and conventions

- Use React/TypeScript and the existing TanStack Router routes. Reuse shared components and the `@/` alias for `src/` where consistent with surrounding code.
- Keep financial/date/storage logic in `src/lib/`; keep shared workbook and filter state in the existing dashboard flow rather than duplicating state per route.
- Preserve the calculation and import invariants in `PLAN.md`: integer-paise amounts, calendar dates without timezone shifts, inclusive cutoffs, transfer accounting, and duplicate transactions.
- Reuse existing monthly aggregation and EMA helpers. Round for display, not during financial calculations.
- Keep account/category configuration user-maintained. Use generated fixtures instead of real financial exports in tests.
- Preserve account-scoped storage, failed-import recovery, and explicit UI errors. Do not silently drop malformed rows or replace the last successful workbook on failure.
- Keep browser Firebase usage limited to authentication. Firestore profile access belongs to the backend; do not add direct browser reads or server credentials.
- Keep the API `Profile` interface, runtime validation, UI consumers, and mocks consistent with the backend contract. Firebase Auth's `uid` and the API response's `id` are intentionally different field names.
- Keep accessible names, keyboard navigation, responsive behavior, and existing chart/filter semantics when changing UI.

## Verification and documentation

- Add focused Vitest cases near the changed module; use `src/test/workbook.ts` for workbook fixtures.
- From the repository root, run `npm run test:web -- <test paths>`, `npm run typecheck`, and `npm run lint --workspace @money-manager/web` for code changes.
- Use the targeted emulator-managed Playwright command in the app README when authentication, persistence, routes, or browser interaction changes.
- Use `npm run build:web` when build-time configuration or production bundling changes.
- Update this app's README for behavior/configuration, PLAN for agreed scope/status, and skill for changed workflows. Update root docs when shared setup or cross-app contracts change.
