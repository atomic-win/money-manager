# Web app

React, TypeScript, Vite, TanStack Router/Charts, and Tailwind/shadcn UI provide an
authenticated financial dashboard. Excel parsing and analysis run in the browser;
workbooks are not uploaded to the API.

## Setup and commands

Follow the root [local development guide](../../README.md#local-development) to
configure `apps/web/.env.local` and start Firebase emulators and the Go API.
From the repository root:

```sh
npm run dev
npm run test:web -- src/lib/api.test.ts src/components/api-check.test.tsx
npm run typecheck
npm run lint --workspace @money-manager/web
npm run build:web
npm run test:e2e
```

For browser-test selection, invoke the workspace runner inside an emulator-managed
command from the repository root:

```sh
npx firebase emulators:exec --only auth,firestore --project demo-money-manager "npm run test:e2e --workspace @money-manager/web -- auth.spec.ts"
```

Use `npm run test:web` for all web unit/component tests and `npm run test:e2e` for
the full browser suite. The browser runner starts its own web/API servers on 4177
and 8181. Do not run emulator-managed commands while those emulator ports are in use.

## Source map

| Path | Responsibility |
| --- | --- |
| `src/router.tsx`, `src/pages/` | Authenticated overview and expense drill-down routes |
| `src/App.tsx`, `src/dashboard-context.ts` | Shared workbook/filter state and dashboard layout |
| `src/components/` | Authentication, API connection check, summaries, charts, and transactions |
| `src/lib/import-xls.ts` | Workbook parsing, validation, and financial data |
| `src/lib/` | Calendar dates, financial calculations, EMA, chart series, storage, and API access |
| `src/config/` | User-maintained account and expense-category configuration |
| `src/test/workbook.ts` | Generated workbook fixtures for unit and browser tests |
| `e2e/` | Playwright authentication and dashboard workflows |

## Behavior and integration

- Google sign-in gates all dashboard routes. Emulator mode simulates Google login locally.
- `src/lib/api.ts` sends a current Firebase ID token to `GET /api/users/me` and validates all five response fields. The UI's **Test API connection** displays the returned ID/email.
- Production and preview builds call `/api/users/me` on the current origin. `VITE_API_BASE_URL` is a development-only origin override. Firebase web settings are build-time variables; see the root [environment guide](../../README.md#web-environment-variables).
- Workbooks and filters persist in localStorage separately for each Firebase UID. Signing out clears the displayed account state, not its saved workbook.
- The dev, build, test, and typecheck scripts copy missing `src/config/accounts.json` and `src/config/expense-categories.json` from the tracked `*.example.json` templates. Edit the ignored copies to match your export. Unknown accounts/categories cause explicit import errors.
- Vite embeds the mappings in browser JavaScript. Git-based deployments use the examples by default; do not publish a build made with private mappings.
- Workbook calculations use INR amounts and integer paise. The profile's preferred currency/locale do not currently alter these calculations or the displayed currency.
- Profiles support currencies `USD` / `INR` and locales `en-US` / `en-IN`. Preferences can be changed through the [PATCH API](../backend/README.md#update-preferences); the web app does not yet include a preference editor.
- Date filters, EMA, cutoff handling, transfer calculations, and drill-down requirements are specified in [PLAN.md](PLAN.md).

## Further reading

Detailed requirements and implementation history are in [PLAN.md](PLAN.md).
Deployment instructions are in the root [README](../../README.md#deploy-to-vercel).
Project-specific instructions for coding agents are in [AGENTS.md](AGENTS.md).
