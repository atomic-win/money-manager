package users_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/apis/router"
	"github.com/atomic-win/money-manager/apps/backend/core"
)

func TestPatchPreferences(t *testing.T) {
	for _, tc := range []struct {
		name     string
		body     string
		header   string
		status   int
		currency core.Currency
		locale   core.Locale
	}{
		{"currency only", `{"preferredCurrency":"INR"}`, "Bearer valid", 204, core.CurrencyINR, ""},
		{"locale only", `{"preferredLocale":"en-IN"}`, "Bearer valid", 204, "", core.LocaleENIN},
		{"both defaults", `{"preferredCurrency":"USD","preferredLocale":"en-US"}`, "Bearer valid", 204, core.CurrencyUSD, core.LocaleENUS},
		{"empty update", `{}`, "Bearer valid", 400, "", ""},
		{"no body", ``, "Bearer valid", 400, "", ""},
		{"null body", `null`, "Bearer valid", 400, "", ""},
		{"array", `[]`, "Bearer valid", 400, "", ""},
		{"unsupported currency", `{"preferredCurrency":"EUR"}`, "Bearer valid", 400, "", ""},
		{"lowercase currency", `{"preferredCurrency":"usd"}`, "Bearer valid", 400, "", ""},
		{"empty currency", `{"preferredCurrency":""}`, "Bearer valid", 400, "", ""},
		{"null currency with valid locale", `{"preferredCurrency":null,"preferredLocale":"en-IN"}`, "Bearer valid", 400, "", ""},
		{"numeric currency", `{"preferredCurrency":1}`, "Bearer valid", 400, "", ""},
		{"unsupported locale with valid currency", `{"preferredCurrency":"INR","preferredLocale":"fr-FR"}`, "Bearer valid", 400, "", ""},
		{"wrong locale case", `{"preferredLocale":"en-us"}`, "Bearer valid", 400, "", ""},
		{"empty locale", `{"preferredLocale":""}`, "Bearer valid", 400, "", ""},
		{"null locale with valid currency", `{"preferredCurrency":"INR","preferredLocale":null}`, "Bearer valid", 400, "", ""},
		{"numeric locale", `{"preferredLocale":1}`, "Bearer valid", 400, "", ""},
		{"userId update", `{"preferredCurrency":"INR","userId":"01941f29-7c00-7abc-8def-0123456789ab"}`, "Bearer valid", 400, "", ""},
		{"identity update", `{"preferredCurrency":"INR","email":"other@example.com"}`, "Bearer valid", 400, "", ""},
		{"invalid JSON", `{"preferredCurrency":`, "Bearer valid", 400, "", ""},
		{"second object", `{"preferredCurrency":"INR"} {}`, "Bearer valid", 400, "", ""},
		{"trailing garbage", `{"preferredCurrency":"INR"} invalid`, "Bearer valid", 400, "", ""},
		{"missing token", `{"preferredCurrency":"INR"}`, "", 401, "", ""},
		{"invalid token", `{"preferredCurrency":"INR"}`, "Bearer invalid", 401, "", ""},
		{"missing profile", `{"preferredCurrency":"INR"}`, "Bearer valid", 404, core.CurrencyINR, ""},
		{"store failure", `{"preferredCurrency":"INR"}`, "Bearer valid", 503, core.CurrencyINR, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			claims := map[string]any{"userId": "01941f29-7c00-7abc-8def-0123456789ac"}
			verifier := verifierFunc(func(_ context.Context, token string) (map[string]any, error) {
				if token != "valid" {
					return nil, core.ErrInvalidToken
				}

				return claims, nil
			})
			calls := 0
			store := userStoreStub{updatePreferences: func(ctx context.Context, userID core.UserID, currency core.Currency, locale core.Locale) error {
				calls++

				if string(userID) != claims["userId"] || ctx.Value(verifiedKey{}) != true || currency != tc.currency || locale != tc.locale {
					t.Fatalf("unexpected update: verified=%v currency=%q locale=%q", ctx.Value(verifiedKey{}), currency, locale)
				}

				if tc.status == http.StatusServiceUnavailable {
					return fmt.Errorf("private database details")
				}

				if tc.status == http.StatusNotFound {
					return fmt.Errorf("update failed: %w", core.ErrUserNotFound)
				}

				return nil
			}}

			req := httptest.NewRequest(http.MethodPatch, "/api/users/me?uid=someone-else", strings.NewReader(tc.body))
			req.Header.Set("Authorization", tc.header)
			req.Header.Set("Content-Type", "application/json")

			res := httptest.NewRecorder()
			router.New(verifier, store, nil, nil).ServeHTTP(res, req)

			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d: %s", res.Code, tc.status, res.Body)
			}

			if res.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("preference responses must not be cached")
			}

			wantCalls := 0
			if tc.status == http.StatusNoContent || tc.status == http.StatusServiceUnavailable || tc.status == http.StatusNotFound {
				wantCalls = 1
			}

			if calls != wantCalls {
				t.Fatalf("store calls = %d, want %d", calls, wantCalls)
			}

			if tc.status == http.StatusNoContent && res.Body.Len() != 0 {
				t.Fatal("204 response must have no body")
			}

			if tc.status >= 400 {
				var body map[string]string

				if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil || body["error"] == "" {
					t.Fatalf("expected explicit error response: %s", res.Body)
				}

				if strings.Contains(res.Body.String(), "private database details") {
					t.Fatal("response leaked internal store error")
				}
			}
		})
	}
}
