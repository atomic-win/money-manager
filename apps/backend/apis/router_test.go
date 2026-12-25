package apis

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

type verifierFunc func(context.Context, string) (map[string]any, error)

type verifiedKey struct{}

func (f verifierFunc) VerifyIDToken(ctx context.Context, token string) (context.Context, map[string]any, error) {
	claims, err := f(ctx, token)
	return context.WithValue(ctx, verifiedKey{}, true), claims, err
}

type userStoreStub struct {
	get               func(context.Context, core.UserID) (core.User, error)
	create            func(context.Context, string, string) (core.User, error)
	updatePreferences func(context.Context, core.UserID, core.Currency, core.Locale) error
}

func (s userStoreStub) Get(ctx context.Context, userID core.UserID) (core.User, error) {
	return s.get(ctx, userID)
}

func (s userStoreStub) Create(ctx context.Context, email, name string) (core.User, error) {
	return s.create(ctx, email, name)
}

func (s userStoreStub) UpdatePreferences(ctx context.Context, userID core.UserID, currency core.Currency, locale core.Locale) error {
	return s.updatePreferences(ctx, userID, currency, locale)
}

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
			NewRouter(verifier, store, []string{"https://web.example.com"}).ServeHTTP(res, req)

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

func TestCORS(t *testing.T) {
	for _, tc := range []struct {
		name   string
		method string
		origin string
		status int
	}{
		{"allowed preflight", "OPTIONS", "https://web.example.com", http.StatusNoContent},
		{"denied preflight", "OPTIONS", "https://other.example.com", http.StatusForbidden},
		{"denied request", "GET", "https://web.example.com.evil.test", http.StatusForbidden},
		{"allowed without token", "GET", "https://web.example.com", http.StatusUnauthorized},
	} {
		t.Run(tc.name, func(t *testing.T) {
			verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
				t.Fatal("preflight or unauthenticated request must not invoke the verifier")
				return nil, nil
			})

			req := httptest.NewRequest(tc.method, "/api/users/me", nil)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Access-Control-Request-Method", "PATCH")
			req.Header.Set("Access-Control-Request-Headers", "authorization,content-type")

			res := httptest.NewRecorder()
			NewRouter(verifier, nil, []string{"https://web.example.com"}).ServeHTTP(res, req)

			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d", res.Code, tc.status)
			}

			allowed := res.Header().Get("Access-Control-Allow-Origin")
			if tc.status == http.StatusForbidden && allowed != "" {
				t.Fatal("must not allow an unrecognized origin")
			}

			if tc.status != http.StatusForbidden && allowed != tc.origin {
				t.Fatal("missing exact allowed origin")
			}

			if tc.status == http.StatusNoContent {
				if res.Header().Get("Access-Control-Allow-Headers") != "Authorization, Content-Type" ||
					res.Header().Get("Access-Control-Allow-Methods") != "GET, PATCH, OPTIONS" {
					t.Fatal("preflight must permit authenticated JSON PATCH requests")
				}
			}
		})
	}
}

func TestSameOriginPatch(t *testing.T) {
	router := NewRouter(nil, nil, nil)

	for _, tc := range []struct {
		origin string
		status int
	}{
		{"https://preview.example.com", http.StatusUnauthorized},
		{"https://other.example.com", http.StatusForbidden},
		{"http://preview.example.com", http.StatusForbidden},
		{"https://preview.example.com:8443", http.StatusForbidden},
	} {
		req := httptest.NewRequest(http.MethodPatch, "/api/users/me", nil)
		req.Host = "preview.example.com"
		req.Header.Set("Origin", tc.origin)

		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)

		if res.Code != tc.status || res.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("origin %q: got %d with headers %v", tc.origin, res.Code, res.Header())
		}
	}
}

func TestParseOrigins(t *testing.T) {
	got, err := middleware.ParseOrigins(" https://web.example.com, http://localhost:5173 ")
	if err != nil || !reflect.DeepEqual(got, []string{"https://web.example.com", "http://localhost:5173"}) {
		t.Fatalf("origins = %v, error = %v", got, err)
	}

	for _, value := range []string{"", "*", "https://*.vercel.app", "https://web.example.com/", "https://web.example.com/path", "https://web.example.com?x=1", "null", "https://user@web.example.com"} {
		if _, err := middleware.ParseOrigins(value); err == nil {
			t.Errorf("accepted invalid origin %q", value)
		}
	}
}

func TestAuthenticationUnavailable(t *testing.T) {
	verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
		return nil, fmt.Errorf("verifier failed: %w", core.ErrAuthUnavailable)
	})

	req := httptest.NewRequest(http.MethodGet, "/api/users/me", nil)
	req.Header.Set("Authorization", "Bearer valid")

	res := httptest.NewRecorder()
	NewRouter(verifier, nil, nil).ServeHTTP(res, req)

	if res.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503: %s", res.Code, res.Body)
	}

	if res.Header().Get("WWW-Authenticate") != "" {
		t.Fatal("a verifier outage must not challenge valid credentials")
	}

	var body map[string]string

	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}

	if body["error"] != "Authentication is temporarily unavailable." {
		t.Fatalf("unexpected error response: %v", body)
	}
}

func TestAuthMiddlewareProtectsRouteGroup(t *testing.T) {
	verifier := verifierFunc(func(_ context.Context, token string) (map[string]any, error) {
		if token != "valid" {
			return nil, core.ErrInvalidToken
		}

		return map[string]any{"email": "alice@example.com"}, nil
	})

	router := gin.New()
	api := router.Group("/api", middleware.Auth(verifier))
	handlerCalls := 0

	api.POST("/example", func(c *gin.Context) {
		handlerCalls++

		claims, ok := middleware.Claims(c)
		if !ok || claims["email"] != "alice@example.com" {
			t.Fatal("handler did not receive the verified claims")
		}

		c.Status(http.StatusNoContent)
	})

	for _, tc := range []struct {
		header string
		status int
	}{
		{"Bearer valid", http.StatusNoContent},
		{"", http.StatusUnauthorized},
		{"Bearer invalid", http.StatusUnauthorized},
	} {
		req := httptest.NewRequest(http.MethodPost, "/api/example", nil)
		req.Header.Set("Authorization", tc.header)

		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)

		if res.Code != tc.status {
			t.Errorf("status = %d, want %d", res.Code, tc.status)
		}
	}

	if handlerCalls != 1 {
		t.Fatalf("handler called %d times; only the authenticated request should reach it", handlerCalls)
	}
}

func TestHealthRemainsPublic(t *testing.T) {
	verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
		t.Fatal("health checks must not verify tokens")
		return nil, nil
	})

	req := httptest.NewRequest(http.MethodGet, "/api/healthz", nil)
	req.Header.Set("Authorization", "Bearer invalid")

	res := httptest.NewRecorder()
	NewRouter(verifier, nil, nil).ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("health status = %d, want 200", res.Code)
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

func TestGinRouteCompatibility(t *testing.T) {
	verifier := verifierFunc(func(context.Context, string) (map[string]any, error) {
		return map[string]any{"email": "alice@example.com"}, nil
	})
	store := userStoreStub{get: func(ctx context.Context, userID core.UserID) (core.User, error) {
		return core.User{UserID: "01941f29-7c00-7abc-8def-0123456789ab"}, nil
	}}
	router := NewRouter(verifier, store, nil)

	for _, tc := range []struct {
		method string
		path   string
		status int
	}{
		{http.MethodHead, "/api/healthz", http.StatusOK},
		{http.MethodGet, "/healthz", http.StatusNotFound},
		{http.MethodHead, "/api/users/me", http.StatusMethodNotAllowed},
		{http.MethodPost, "/api/users/me", http.StatusMethodNotAllowed},
		{http.MethodGet, "/api/users/me/", http.StatusNotFound},
		{http.MethodGet, "/api/me", http.StatusNotFound},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("Authorization", "Bearer valid")

		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)

		if res.Code != tc.status {
			t.Errorf("%s %s: status = %d, want %d", tc.method, tc.path, res.Code, tc.status)
		}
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
	NewRouter(verifier, store, nil).ServeHTTP(res, req)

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
			NewRouter(verifier, store, nil).ServeHTTP(res, req)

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
			NewRouter(verifier, store, nil).ServeHTTP(res, req)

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
