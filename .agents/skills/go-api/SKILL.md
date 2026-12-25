---
name: go-api
description: Implement and validate HTTP APIs and persistence boundaries in Go projects.
---

# Go API

1. Follow existing package boundaries. Prefer one handler per file, with exported operations before private helpers. Share HTTP helpers across resources in a package that does not import the handlers; keep route registration separate to avoid import cycles.
2. Keep HTTP request DTOs in the API layer. Pass only needed domain values across core/persistence interfaces, not transport structs or whole objects when an identifier suffices. Use named identifier types and convert primitive values only at external boundaries.
3. Use narrow, resource-specific store interfaces and concise methods such as `List`, `Get`, `Create`, `Update`, and `Delete`. Separate receivers can share a database client. Compose get-or-create in the caller: read, atomically create if absent, then re-read on a concurrent creation conflict.
4. Propagate request contexts to downstream calls. Derive resource ownership from authenticated identity and preserve transaction/retry semantics.
5. Map failures to explicit HTTP responses; log internal context without exposing credentials or implementation details. Keep serialization and consumers consistent.
6. Colocate handler tests with their implementations. Follow [Go API testing](../go-api-testing/SKILL.md) for HTTP contracts and persistence integration tests.
7. Use the project's formatter and lint checks, defaulting to `gofmt` when no formatter is configured. From the relevant Go module, run targeted `go test`, `go vet ./...`, and `go build ./...`. Use race detection for concurrency changes; skipped integration tests do not validate persistence.
