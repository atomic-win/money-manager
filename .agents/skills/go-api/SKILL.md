---
name: go-api
description: Implement and validate HTTP APIs and persistence boundaries in Go projects.
---

# Go API

1. Read project instructions and follow existing package and dependency boundaries. Keep handlers focused on HTTP concerns and use narrow interfaces where substitution is needed.
2. Propagate request contexts to downstream calls. Derive resource ownership from authenticated identity and preserve transaction/retry semantics.
3. Map failures to explicit HTTP responses; log internal context without exposing credentials or implementation details. Keep serialization and consumers consistent.
4. Add focused handler tests and integration tests for changed persistence behavior. Use isolated test data and clean up only those resources.
5. Format with `gofmt`; from the relevant Go module, run targeted `go test`, `go vet ./...`, and `go build ./...`. Use race detection for concurrency changes; skipped integration tests do not validate persistence.
