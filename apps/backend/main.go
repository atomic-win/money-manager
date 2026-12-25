package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/apis/router"
	"github.com/atomic-win/money-manager/apps/backend/infra"
	"github.com/gin-gonic/gin"
)

func run() error {
	projectID := os.Getenv("FIREBASE_PROJECT_ID")
	if projectID == "" {
		return errors.New("FIREBASE_PROJECT_ID is required")
	}

	if os.Getenv("VERCEL") == "1" && os.Getenv("FIREBASE_AUTH_EMULATOR_HOST") != "" {
		return errors.New("the Auth emulator must not be configured on Vercel")
	}

	if os.Getenv("VERCEL") == "1" && os.Getenv("FIRESTORE_EMULATOR_HOST") != "" {
		return errors.New("the Firestore emulator must not be configured on Vercel")
	}

	var origins []string

	if os.Getenv("VERCEL") != "1" {
		var err error

		origins, err = middleware.ParseOrigins(os.Getenv("ALLOWED_ORIGINS"))
		if err != nil {
			return err
		}
	}

	authClient, err := infra.NewFirebaseAuth(context.Background(), projectID, os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"))
	if err != nil {
		return err
	}

	userStore, err := infra.NewFirestoreUsers(context.Background(), projectID, os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"))
	if err != nil {
		return err
	}

	defer func() {
		if err := userStore.Close(); err != nil {
			slog.Error("Could not close Firestore client", "error", err)
		}
	}()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}

	gin.SetMode(gin.ReleaseMode)

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           router.New(authClient, userStore, userStore.AccountGroups(), origins),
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
