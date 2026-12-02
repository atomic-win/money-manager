# Backend development guidance

Read the root [AGENTS.md](../../AGENTS.md), this app's [README.md](README.md), and
[PLAN.md](PLAN.md). For API or persistence changes, read the
[backend-api skill](../../.agents/skills/backend-api/SKILL.md).

## Boundaries and conventions

- Keep dependency wiring in `main.go`, HTTP behavior in `apis/`, plain Go models/contracts in `core/`, and Firebase/Firestore implementations in `infra/`.
- Separate logical steps with a single blank line in Go code and tests. Keep related statements and assignment/error-check pairs together; use `gofmt` for standard formatting.
- `core/` must not import Gin or Firebase SDKs. Depend on narrow interfaces at the HTTP boundary so tests can substitute verification/storage behavior.
- Register business routes on the existing authenticated `/api` group. Keep health checks public and CORS preflight ahead of authentication.
- Do not add `HEAD` routes for normal business APIs. Keep `HEAD` support for `/healthz`.
- Read verified identity through `middleware.Profile`; never use a query/body UID to select the current user's Firestore document.
- Pass request contexts through to storage. Preserve Firestore transaction retries and never overwrite an existing profile during automatic creation.
- Keep response JSON, Firestore field tags, and the frontend's contract consistent. User IDs are Firebase UID strings; defaults apply to new documents only.
- Return explicit HTTP errors and log internal failures without exposing credentials or implementation details in responses. Preserve no-store headers and existing authentication/CORS behavior.
- Use the existing environment configuration and Firebase initialization helper. Do not hard-code production credentials or enable emulators on Vercel.

## Verification and documentation

- Format modified Go files with `gofmt`.
- Run focused tests first, then `go vet ./...` and `go build ./...` from this app directory for backend changes.
- Route/authentication regressions belong in `apis/router_test.go`; startup regressions in `main_test.go`; Firestore persistence/concurrency cases in `infra/users_test.go`.
- Run changed Firestore cases against an emulator; a skipped integration test is not evidence that persistence works. Tests must use unique documents and clean up only their own data.
- Update frontend consumers and browser checks when the public contract changes.
- Keep README behavior/configuration, PLAN scope/status, and the skill workflow current in the same change. Update root docs for shared setup or cross-app behavior.
