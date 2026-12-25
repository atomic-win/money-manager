package infra

import (
	"context"
	"fmt"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"google.golang.org/api/option"
)

type firebaseUIDKey struct{}

type FirebaseAuth struct {
	client *auth.Client
}

func newFirebaseApp(ctx context.Context, projectID, credentialsJSON string) (*firebase.App, error) {
	var options []option.ClientOption

	if credentialsJSON != "" {
		options = append(options, option.WithCredentialsJSON([]byte(credentialsJSON)))
	}

	return firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, options...)
}

func NewFirebaseAuth(ctx context.Context, projectID, credentialsJSON string) (*FirebaseAuth, error) {
	app, err := newFirebaseApp(ctx, projectID, credentialsJSON)
	if err != nil {
		return nil, err
	}

	client, err := app.Auth(ctx)
	if err != nil {
		return nil, err
	}

	return &FirebaseAuth{client: client}, nil
}

func (a *FirebaseAuth) VerifyIDToken(ctx context.Context, raw string) (context.Context, map[string]any, error) {
	token, err := a.client.VerifyIDToken(ctx, raw)
	if err != nil {
		if auth.IsCertificateFetchFailed(err) {
			return ctx, nil, fmt.Errorf("%w: %w", core.ErrAuthUnavailable, err)
		}

		return ctx, nil, fmt.Errorf("%w: %w", core.ErrInvalidToken, err)
	}

	if token.Claims == nil {
		token.Claims = make(map[string]any)
	}

	if _, ok := token.Claims["userId"]; !ok {
		token.Claims["userId"] = ""
	}

	return context.WithValue(ctx, firebaseUIDKey{}, token.UID), token.Claims, nil
}
