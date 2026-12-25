---
name: go-api-testing
description: Write and validate Go HTTP API tests for authentication, request validation, response contracts, and persistence behavior.
---

# Go API testing

1. Pair handlers with colocated `*_test.go` files. Share verifier and store stubs in a package-local test file. Use an external test package when importing the real router would create a cycle.
2. Drive the router with `httptest` requests and recorders. Use named table cases for success, malformed requests, and expected failures. Test shared middleware behavior once across the relevant routes.
3. Assert rejected requests never reach storage. For accepted requests, verify call counts, authenticated identity, context propagation, and decoded arguments. Check that client-supplied identifiers cannot override ownership.
4. Exercise contract-specific edge cases: omitted fields versus null and zero, unknown fields, trailing JSON, boundary values, and partial or combined updates. Check invalid combinations cannot partially persist.
5. Verify status, relevant headers, and response shape independently of production models. Distinguish empty arrays, null, and empty bodies. Check wrapped domain errors and ensure unexpected failures never expose internal details.
6. Test persistence separately against an isolated database or emulator. Exercise concurrent writes, no-ops, and preservation of unrelated records. Clean up only test-owned data. Run focused `go test` cases and use `-race` for concurrency changes; confirm integration cases actually ran.
