package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"firebase.google.com/go/v4/auth"
)

type tokenVerifier interface {
	VerifyIDToken(context.Context, string) (*auth.Token, error)
}

type profile struct {
	UID   string `json:"uid"`
	Email string `json:"email,omitempty"`
	Name  string `json:"name,omitempty"`
}

func newHandler(verifier tokenVerifier, origins []string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/me", func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Fields(r.Header.Get("Authorization"))
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			w.Header().Set("WWW-Authenticate", "Bearer")
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "A Firebase ID token is required."})
			return
		}
		token, err := verifier.VerifyIDToken(r.Context(), parts[1])
		if err != nil {
			if auth.IsCertificateFetchFailed(err) {
				slog.Error("Could not fetch Firebase verification certificates", "error", err)
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Authentication is temporarily unavailable."})
				return
			}
			slog.Warn("Firebase ID token verification failed")
			w.Header().Set("WWW-Authenticate", "Bearer")
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "The Firebase ID token is invalid or expired."})
			return
		}
		email, _ := token.Claims["email"].(string)
		name, _ := token.Claims["name"].(string)
		writeJSON(w, http.StatusOK, profile{UID: token.UID, Email: email, Name: name})
	})

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Add("Vary", "Origin")
		origin := r.Header.Get("Origin")
		if origin != "" {
			if !slices.Contains(origins, origin) {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "This origin is not allowed."})
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("Could not write API response", "error", err)
	}
}

func parseOrigins(value string) ([]string, error) {
	if strings.TrimSpace(value) == "" {
		return nil, fmt.Errorf("ALLOWED_ORIGINS must contain at least one web origin")
	}
	var origins []string
	for raw := range strings.SplitSeq(value, ",") {
		origin := strings.TrimSpace(raw)
		parsed, err := url.Parse(origin)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" ||
			parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || strings.Contains(origin, "*") {
			return nil, fmt.Errorf("invalid ALLOWED_ORIGINS entry %q: use an exact http(s) origin without a path or wildcard", origin)
		}
		origins = append(origins, origin)
	}
	return origins, nil
}
