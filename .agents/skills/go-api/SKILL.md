---
name: go-api
description: Implement and validate HTTP APIs and persistence boundaries in Go projects.
---

# Go API

1. Read project instructions and follow existing package and dependency boundaries. Keep handlers focused on HTTP concerns and use narrow interfaces where substitution is needed.
2. Keep HTTP request DTOs in the API layer. Pass only needed domain values across core/persistence interfaces, not transport structs or whole objects when an identifier suffices. Use named identifier types and convert primitive values only at external boundaries.
3. Keep lookup and creation as separate store operations. Compose get-or-create in the caller, using atomic create-if-absent and re-reading after concurrent creation rather than overwriting existing data.
4. Propagate request contexts to downstream calls. Derive resource ownership from authenticated identity and preserve transaction/retry semantics.
5. Map failures to explicit HTTP responses; log internal context without exposing credentials or implementation details. Keep serialization and consumers consistent.
6. Add focused handler tests and integration tests for changed persistence behavior. Use isolated test data and clean up only those resources.
7. Use the project's formatter and lint checks, defaulting to `gofmt` when no formatter is configured. From the relevant Go module, run targeted `go test`, `go vet ./...`, and `go build ./...`. Use race detection for concurrency changes; skipped integration tests do not validate persistence.
