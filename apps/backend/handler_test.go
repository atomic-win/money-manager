package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"firebase.google.com/go/v4/auth"
)

type verifierFunc func(context.Context, string) (*auth.Token, error)

func (f verifierFunc) VerifyIDToken(ctx context.Context, token string) (*auth.Token, error) {
	return f(ctx, token)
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
			verifier := verifierFunc(func(_ context.Context, token string) (*auth.Token, error) {
				if token != "valid" {
					return nil, errors.New("invalid token")
				}
				return &auth.Token{UID: "verified-user", Claims: map[string]any{"email": "alice@example.com", "name": "Alice"}}, nil
			})
			req := httptest.NewRequest(http.MethodGet, "/api/me?uid=someone-else", nil)
			req.Header.Set("Authorization", tc.header)
			res := httptest.NewRecorder()
			newHandler(verifier, []string{"https://web.example.com"}).ServeHTTP(res, req)
			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d: %s", res.Code, tc.status, res.Body)
			}
			if res.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("authenticated responses must not be cached")
			}
			if tc.status == http.StatusOK {
				var got profile
				if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
					t.Fatal(err)
				}
				if got.UID != "verified-user" || got.Email != "alice@example.com" || got.Name != "Alice" {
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
			verifier := verifierFunc(func(context.Context, string) (*auth.Token, error) {
				t.Fatal("preflight or unauthenticated request must not invoke the verifier")
				return nil, nil
			})
			req := httptest.NewRequest(tc.method, "/api/me", nil)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("Access-Control-Request-Method", "GET")
			req.Header.Set("Access-Control-Request-Headers", "authorization")
			res := httptest.NewRecorder()
			newHandler(verifier, []string{"https://web.example.com"}).ServeHTTP(res, req)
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
	got, err := parseOrigins(" https://web.example.com, http://localhost:5173 ")
	if err != nil || !reflect.DeepEqual(got, []string{"https://web.example.com", "http://localhost:5173"}) {
		t.Fatalf("origins = %v, error = %v", got, err)
	}
	for _, value := range []string{"", "*", "https://*.vercel.app", "https://web.example.com/", "https://web.example.com/path", "https://web.example.com?x=1", "null", "https://user@web.example.com"} {
		if _, err := parseOrigins(value); err == nil {
			t.Errorf("accepted invalid origin %q", value)
		}
	}
}

func TestHostedAPIRejectsEmulatorConfiguration(t *testing.T) {
	t.Setenv("VERCEL", "1")
	t.Setenv("FIREBASE_PROJECT_ID", "demo-money-manager")
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
	if err := run(); err == nil || err.Error() != "the Auth emulator must not be configured on Vercel" {
		t.Fatalf("unexpected startup error: %v", err)
	}
}
