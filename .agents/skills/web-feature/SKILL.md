---
name: web-feature
description: Change the React UI, workbook analysis, or API consumers in apps/web.
---

# Web feature

1. Read [web guidance](../../../apps/web/AGENTS.md) and the relevant [plan](../../../apps/web/PLAN.md) requirements.
2. Reuse existing components and `src/lib/` helpers. Add a focused regression test using generated workbook fixtures where needed.
3. From the repository root, run `npm run test:web -- <test paths>`, `npm run typecheck`, and `npm run lint --workspace @money-manager/web`. For browser changes, use the [browser check instructions](../../../apps/web/README.md#setup-and-commands).
4. Update affected app docs and coordinate API contract changes with the backend.
