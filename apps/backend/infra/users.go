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

func (s *FirestoreUsers) GetOrCreate(ctx context.Context, profile core.Profile) (core.User, error) {
	ref := s.client.Collection("users").Doc(profile.UID)

	var user core.User
	err := s.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snapshot, err := tx.Get(ref)
		if status.Code(err) == codes.NotFound {
			user = core.User{
				ID: profile.UID, Email: profile.Email, Name: profile.Name,
				PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS,
			}

			return tx.Create(ref, user)
		}

		if err != nil {
			return err
		}

		user = core.User{ID: profile.UID}
		return snapshot.DataTo(&user)
	})
	if err != nil {
		return core.User{}, fmt.Errorf("get or create user: %w", err)
	}

	return user, nil
}

func (s *FirestoreUsers) UpdatePreferences(ctx context.Context, profile core.Profile, preferences core.UserPreferences) error {
	var updates []firestore.Update
	if preferences.PreferredCurrency != "" {
		updates = append(updates, firestore.Update{Path: "preferredCurrency", Value: preferences.PreferredCurrency})
	}
	if preferences.PreferredLocale != "" {
		updates = append(updates, firestore.Update{Path: "preferredLocale", Value: preferences.PreferredLocale})
	}

	_, err := s.client.Collection("users").Doc(profile.UID).Update(ctx, updates)
	if status.Code(err) == codes.NotFound {
		return core.ErrUserNotFound
	}
	if err != nil {
		return fmt.Errorf("update user preferences: %w", err)
	}

	return nil
}
