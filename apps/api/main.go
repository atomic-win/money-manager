package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"time"

	firebase "firebase.google.com/go/v4"
	"google.golang.org/api/option"
)

func run() error {
	projectID := os.Getenv("FIREBASE_PROJECT_ID")
	if projectID == "" {
		return errors.New("FIREBASE_PROJECT_ID is required")
	}
	if os.Getenv("VERCEL") == "1" && os.Getenv("FIREBASE_AUTH_EMULATOR_HOST") != "" {
		return errors.New("the Auth emulator must not be configured on Vercel")
	}
	origins, err := parseOrigins(os.Getenv("ALLOWED_ORIGINS"))
	if err != nil {
		return err
	}
	var options []option.ClientOption
	if credentials := os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"); credentials != "" {
		options = append(options, option.WithCredentialsJSON([]byte(credentials)))
	}
	app, err := firebase.NewApp(context.Background(), &firebase.Config{ProjectID: projectID}, options...)
	if err != nil {
		return err
	}
	authClient, err := app.Auth(context.Background())
	if err != nil {
		return err
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           newHandler(authClient, origins),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	slog.Info("Starting API", "port", port, "project", projectID)
	return server.ListenAndServe()
}

func main() {
	if err := run(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("API stopped", "error", err)
		os.Exit(1)
	}
}
