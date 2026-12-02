package apis

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

type verifierFunc func(context.Context, string) (core.Profile, error)

func (f verifierFunc) VerifyIDToken(ctx context.Context, token string) (core.Profile, error) {
	return f(ctx, token)
}

type userStoreFunc func(context.Context, core.Profile) (core.User, error)

func (f userStoreFunc) GetOrCreate(ctx context.Context, profile core.Profile) (core.User, error) {
	return f(ctx, profile)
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
			verifier := verifierFunc(func(_ context.Context, token string) (core.Profile, error) {
				if token != "valid" {
					return core.Profile{}, core.ErrInvalidToken
				}

				return core.Profile{UID: "verified-user", Email: "alice@example.com", Name: "Alice"}, nil
			})

			want := core.User{ID: "verified-user", Email: "alice@example.com", Name: "Saved Alice", PreferredCurrency: "EUR", PreferredLocale: "fr-FR"}
			calls := 0
			store := userStoreFunc(func(_ context.Context, profile core.Profile) (core.User, error) {
				calls++
				if tc.status != http.StatusOK || profile != (core.Profile{UID: "verified-user", Email: "alice@example.com", Name: "Alice"}) {
					t.Fatalf("unexpected store access: %+v", profile)
				}

				return want, nil
			})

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
					"id": want.ID, "email": want.Email, "name": want.Name,
					"preferredCurrency": want.PreferredCurrency, "preferredLocale": want.PreferredLocale,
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
			verifier := verifierFunc(func(context.Context, string) (core.Profile, error) {
				t.Fatal("preflight or unauthenticated request must not invoke the verifier")
				return core.Profile{}, nil
			})

			req := httptest.NewRequest(tc.method, "/api/users/me", nil)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Access-Control-Request-Method", "GET")
			req.Header.Set("Access-Control-Request-Headers", "authorization")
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
			if tc.status == http.StatusNoContent && res.Header().Get("Access-Control-Allow-Headers") != "Authorization" {
				t.Fatal("preflight must permit the bearer header")
			}
		})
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
	verifier := verifierFunc(func(context.Context, string) (core.Profile, error) {
		return core.Profile{}, fmt.Errorf("verifier failed: %w", core.ErrAuthUnavailable)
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
	verifier := verifierFunc(func(_ context.Context, token string) (core.Profile, error) {
		if token != "valid" {
			return core.Profile{}, core.ErrInvalidToken
		}

		return core.Profile{UID: "verified-user"}, nil
	})

	router := gin.New()
	api := router.Group("/api", middleware.Auth(verifier))
	handlerCalls := 0
	api.POST("/example", func(c *gin.Context) {
		handlerCalls++
		profile, ok := middleware.Profile(c)
		if !ok || profile.UID != "verified-user" {
			t.Fatal("handler did not receive the verified profile")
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
	verifier := verifierFunc(func(context.Context, string) (core.Profile, error) {
		t.Fatal("health checks must not verify tokens")
		return core.Profile{}, nil
	})

	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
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
	verifier := verifierFunc(func(context.Context, string) (core.Profile, error) {
		return core.Profile{UID: "verified-user"}, nil
	})
	store := userStoreFunc(func(_ context.Context, profile core.Profile) (core.User, error) {
		return core.User{ID: profile.UID}, nil
	})
	router := NewRouter(verifier, store, nil)

	for _, tc := range []struct {
		method string
		path   string
		status int
	}{
		{http.MethodHead, "/healthz", http.StatusOK},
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
	verifier := verifierFunc(func(context.Context, string) (core.Profile, error) {
		return core.Profile{UID: "verified-user"}, nil
	})
	store := userStoreFunc(func(context.Context, core.Profile) (core.User, error) {
		return core.User{}, fmt.Errorf("private database details")
	})

	req := httptest.NewRequest(http.MethodGet, "/api/users/me", nil)
	req.Header.Set("Authorization", "Bearer valid")
	res := httptest.NewRecorder()
	NewRouter(verifier, store, nil).ServeHTTP(res, req)

	if res.Code != http.StatusServiceUnavailable || res.Body.String() != `{"error":"User profile is temporarily unavailable."}` {
		t.Fatalf("unexpected response: %d %s", res.Code, res.Body)
	}
}
