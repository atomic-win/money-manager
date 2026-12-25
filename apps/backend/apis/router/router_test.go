package router

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

type verifierFunc func(context.Context, string) (map[string]any, error)

func (f verifierFunc) VerifyIDToken(ctx context.Context, token string) (context.Context, map[string]any, error) {
	claims, err := f(ctx, token)
	return ctx, claims, err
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
			New(verifier, nil, nil, []string{"https://web.example.com"}).ServeHTTP(res, req)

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
					res.Header().Get("Access-Control-Allow-Methods") != "GET, POST, PATCH, DELETE, OPTIONS" {
					t.Fatal("preflight must permit authenticated JSON PATCH requests")
				}
			}
		})
	}
}

func TestSameOriginPatch(t *testing.T) {
	router := New(nil, nil, nil, nil)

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
	New(verifier, nil, nil, nil).ServeHTTP(res, req)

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
	New(verifier, nil, nil, nil).ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("health status = %d, want 200", res.Code)
	}
}

func TestGinRouteCompatibility(t *testing.T) {
	router := New(nil, nil, nil, nil)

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
