---
name: backend-api
description: Change Go API routes, Firebase authentication, or Firestore persistence in apps/backend.
---

# Backend API

1. Read [backend guidance](../../../apps/backend/AGENTS.md) and the relevant [plan](../../../apps/backend/PLAN.md) requirements.
2. Keep HTTP, core, and infrastructure responsibilities separate. Add a focused regression test for the changed behavior.
3. From `apps/backend`, format changed files with `gofmt`, then run relevant `go test` selectors, `go vet ./...`, and `go build ./...`. For storage changes, use the [Firestore emulator checks](../../../apps/backend/README.md#setup-and-commands).
4. Update affected app docs and web types, validation, and callers if the contract changes.
