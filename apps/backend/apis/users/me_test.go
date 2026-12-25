package users_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/apis/router"
	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func TestMeRequiresVerifiedIdentity(t *testing.T) {
	for _, tc := range []struct {
		name   string
		header string
		status int
	}{
		{"missing", "", http.StatusUnauthorized},
		{"wrong scheme", "Basic abc", http.StatusUnauthorized},
		{"empty bearer", "Bearer", http.StatusUnauthorized},
		{"extra fields", "Bearer valid extra", http.StatusUnauthorized},
		{"invalid token", "Bearer invalid", http.StatusUnauthorized},
		{"valid", "Bearer valid", http.StatusOK},
		{"case insensitive scheme", "bearer valid", http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			verifier := verifierFunc(func(_ context.Context, token string) (map[string]any, error) {
				if token != "valid" {
					return nil, core.ErrInvalidToken
				}

				return map[string]any{"email": "alice@example.com", "name": "Alice"}, nil
			})

			want := core.User{UserID: "01941f29-7c00-7abc-8def-0123456789ab", Email: "alice@example.com", Name: "Saved Alice", PreferredCurrency: core.CurrencyINR, PreferredLocale: core.LocaleENIN}
			calls := 0
			store := userStoreStub{get: func(ctx context.Context, userID core.UserID) (core.User, error) {
				calls++

				if tc.status != http.StatusOK || userID != "" || ctx.Value(verifiedKey{}) != true {
					t.Fatal("unexpected or unverified store access")
				}

				return want, nil
			}}

			req := httptest.NewRequest(http.MethodGet, "/api/users/me?uid=someone-else", nil)
			req.Header.Set("Authorization", tc.header)

			res := httptest.NewRecorder()
			router.New(verifier, store, nil, []string{"https://web.example.com"}).ServeHTTP(res, req)

			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d: %s", res.Code, tc.status, res.Body)
			}

			if res.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("authenticated responses must not be cached")
			}

			if tc.status == http.StatusOK {
				var got map[string]string

				if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
					t.Fatal(err)
				}

				if calls != 1 || !reflect.DeepEqual(got, map[string]string{
					"userId": string(want.UserID),
					"email":  want.Email, "name": want.Name,
					"preferredCurrency": string(want.PreferredCurrency), "preferredLocale": string(want.PreferredLocale),
				}) {
					t.Fatalf("unexpected profile: %+v", got)
				}
			} else if res.Header().Get("WWW-Authenticate") != "Bearer" {
				t.Fatal("missing bearer challenge")
			}
		})
	}
}

func TestMeReportsMissingMiddleware(t *testing.T) {
	router := gin.New()
	router.GET("/api/users/me", users.Me(nil))

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/users/me", nil))

	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500 for incorrectly configured route", res.Code)
	}
}

func TestMeReportsStoreFailure(t *testing.T) {
	verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
		return map[string]any{"email": "alice@example.com"}, nil
	})
	store := userStoreStub{get: func(context.Context, core.UserID) (core.User, error) {
		return core.User{}, fmt.Errorf("private database details")
	}}

	req := httptest.NewRequest(http.MethodGet, "/api/users/me", nil)
	req.Header.Set("Authorization", "Bearer valid")

	res := httptest.NewRecorder()
	router.New(verifier, store, nil, nil).ServeHTTP(res, req)

	if res.Code != http.StatusServiceUnavailable || res.Body.String() != `{"error":"User profile is temporarily unavailable."}` {
		t.Fatalf("unexpected response: %d %s", res.Code, res.Body)
	}
}

func TestMeCreatesMissingUser(t *testing.T) {
	for _, tc := range []struct {
		name      string
		createErr error
		readErr   error
		status    int
		reads     int
	}{
		{"created", nil, nil, http.StatusOK, 1},
		{"created concurrently", fmt.Errorf("conflict: %w", core.ErrUserAlreadyExists), nil, http.StatusOK, 2},
		{"creation failed", fmt.Errorf("private creation error"), nil, http.StatusServiceUnavailable, 1},
		{"reread failed", core.ErrUserAlreadyExists, fmt.Errorf("private read error"), http.StatusServiceUnavailable, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			claims := map[string]any{"userId": "01941f29-7c00-7abc-8def-0123456789ac", "email": "alice@example.com", "name": "Alice"}
			verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
				return claims, nil
			})
			want := core.User{UserID: "01941f29-7c00-7abc-8def-0123456789ab", Email: "alice@example.com", Name: "Alice", PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS}
			reads, creates := 0, 0
			store := userStoreStub{
				get: func(ctx context.Context, userID core.UserID) (core.User, error) {
					reads++

					if string(userID) != claims["userId"] || ctx.Value(verifiedKey{}) != true {
						t.Fatal("expected verified context and user ID from claims")
					}

					if reads == 1 {
						return core.User{}, fmt.Errorf("lookup: %w", core.ErrUserNotFound)
					}

					return want, tc.readErr
				},
				create: func(ctx context.Context, email, name string) (core.User, error) {
					creates++

					if ctx.Value(verifiedKey{}) != true || email != want.Email || name != want.Name {
						t.Fatalf("unexpected creation claims: %q, %q", email, name)
					}

					return want, tc.createErr
				},
			}

			req := httptest.NewRequest(http.MethodGet, "/api/users/me?uid=someone-else", nil)
			req.Header.Set("Authorization", "Bearer valid")

			res := httptest.NewRecorder()
			router.New(verifier, store, nil, nil).ServeHTTP(res, req)

			if res.Code != tc.status || reads != tc.reads || creates != 1 {
				t.Fatalf("status=%d reads=%d creates=%d: %s", res.Code, reads, creates, res.Body)
			}

			if tc.status == http.StatusOK {
				var got core.User

				if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil || got != want {
					t.Fatalf("unexpected profile: %+v, error: %v", got, err)
				}
			} else if res.Body.String() != `{"error":"User profile is temporarily unavailable."}` {
				t.Fatalf("unexpected error: %s", res.Body)
			}
		})
	}
}
