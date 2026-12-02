package infra

import (
	"context"
	"fmt"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type FirestoreUsers struct {
	client *firestore.Client
}

func NewFirestoreUsers(ctx context.Context, projectID, credentialsJSON string) (*FirestoreUsers, error) {
	app, err := newFirebaseApp(ctx, projectID, credentialsJSON)
	if err != nil {
		return nil, err
	}

	client, err := app.Firestore(ctx)
	if err != nil {
		return nil, err
	}

	return &FirestoreUsers{client: client}, nil
}

func (s *FirestoreUsers) Close() error {
	return s.client.Close()
}

func (s *FirestoreUsers) Get(ctx context.Context, userID string) (core.User, error) {
	snapshot, err := s.client.Collection("users").Doc(userID).Get(ctx)
	if status.Code(err) == codes.NotFound {
		return core.User{}, core.ErrUserNotFound
	}
	if err != nil {
		return core.User{}, fmt.Errorf("get user: %w", err)
	}

	user := core.User{ID: userID}
	if err := snapshot.DataTo(&user); err != nil {
		return core.User{}, fmt.Errorf("decode user: %w", err)
	}

	return user, nil
}

func (s *FirestoreUsers) Create(ctx context.Context, profile core.Profile) (core.User, error) {
	ref := s.client.Collection("users").Doc(profile.UID)
	user := core.User{
		ID: profile.UID, Email: profile.Email, Name: profile.Name,
		PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS,
	}

	err := s.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		_, err := tx.Get(ref)
		if err == nil {
			return core.ErrUserAlreadyExists
		}

		if status.Code(err) != codes.NotFound {
			return err
		}

		return tx.Create(ref, user)
	})
	if status.Code(err) == codes.AlreadyExists {
		return core.User{}, core.ErrUserAlreadyExists
	}
	if err != nil {
		return core.User{}, fmt.Errorf("create user: %w", err)
	}

	return user, nil
}

func (s *FirestoreUsers) UpdatePreferences(ctx context.Context, userID string, currency core.Currency, locale core.Locale) error {
	var updates []firestore.Update
	if currency != "" {
		updates = append(updates, firestore.Update{Path: "preferredCurrency", Value: currency})
	}
	if locale != "" {
		updates = append(updates, firestore.Update{Path: "preferredLocale", Value: locale})
	}

	_, err := s.client.Collection("users").Doc(userID).Update(ctx, updates)
	if status.Code(err) == codes.NotFound {
		return core.ErrUserNotFound
	}
	if err != nil {
		return fmt.Errorf("update user preferences: %w", err)
	}

	return nil
}
