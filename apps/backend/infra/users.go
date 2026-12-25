package infra

import (
	"context"
	"fmt"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/google/uuid"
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

func (s *FirestoreUsers) userDocument(ctx context.Context) (*firestore.DocumentRef, error) {
	uid, _ := ctx.Value(firebaseUIDKey{}).(string)
	if uid == "" {
		return nil, fmt.Errorf("missing verified Firebase UID")
	}

	return s.client.Collection("users").Doc(uid), nil
}

func (s *FirestoreUsers) Get(ctx context.Context, _ core.UserID) (core.User, error) {
	ref, err := s.userDocument(ctx)
	if err != nil {
		return core.User{}, err
	}

	snapshot, err := ref.Get(ctx)
	if status.Code(err) == codes.NotFound {
		return core.User{}, core.ErrUserNotFound
	}

	if err != nil {
		return core.User{}, fmt.Errorf("get user: %w", err)
	}

	return userFromSnapshot(snapshot)
}

func userFromSnapshot(snapshot *firestore.DocumentSnapshot) (core.User, error) {
	var document struct {
		Profile *core.User `firestore:"profile"`
	}

	if err := snapshot.DataTo(&document); err != nil {
		return core.User{}, fmt.Errorf("decode user: %w", err)
	}

	if document.Profile == nil {
		return core.User{}, core.ErrUserNotFound
	}

	id, err := uuid.Parse(string(document.Profile.UserID))
	if err != nil || id.Version() != 7 || id.Variant() != uuid.RFC4122 || id.String() != string(document.Profile.UserID) {
		return core.User{}, fmt.Errorf("decode user: invalid profile.userId")
	}

	return *document.Profile, nil
}

func (s *FirestoreUsers) Create(ctx context.Context, email, name string) (core.User, error) {
	ref, err := s.userDocument(ctx)
	if err != nil {
		return core.User{}, err
	}

	id, err := uuid.NewV7()
	if err != nil {
		return core.User{}, fmt.Errorf("generate user ID: %w", err)
	}

	user := core.User{
		UserID:            core.UserID(id.String()),
		Email:             email,
		Name:              name,
		PreferredCurrency: core.CurrencyUSD,
		PreferredLocale:   core.LocaleENUS,
	}

	err = s.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snapshot, err := tx.Get(ref)
		if err == nil && snapshot.Data()["profile"] != nil {
			return core.ErrUserAlreadyExists
		}

		if err != nil && status.Code(err) != codes.NotFound {
			return err
		}

		return tx.Set(ref, map[string]any{
			"profile": map[string]any{
				"userId":            user.UserID,
				"email":             user.Email,
				"name":              user.Name,
				"preferredCurrency": user.PreferredCurrency,
				"preferredLocale":   user.PreferredLocale,
				"createdAt":         firestore.ServerTimestamp,
				"updatedAt":         firestore.ServerTimestamp,
			},
		}, firestore.MergeAll)
	})

	if err != nil {
		return core.User{}, fmt.Errorf("create user: %w", err)
	}

	return user, nil
}

func (s *FirestoreUsers) UpdatePreferences(ctx context.Context, _ core.UserID, currency core.Currency, locale core.Locale) error {
	ref, err := s.userDocument(ctx)
	if err != nil {
		return err
	}

	err = s.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		snapshot, err := tx.Get(ref)

		if status.Code(err) == codes.NotFound {
			return core.ErrUserNotFound
		}

		if err != nil {
			return err
		}

		user, err := userFromSnapshot(snapshot)
		if err != nil {
			return err
		}

		var updates []firestore.Update

		if currency != "" && currency != user.PreferredCurrency {
			updates = append(updates, firestore.Update{Path: "profile.preferredCurrency", Value: currency})
		}

		if locale != "" && locale != user.PreferredLocale {
			updates = append(updates, firestore.Update{Path: "profile.preferredLocale", Value: locale})
		}

		if len(updates) == 0 {
			return nil
		}

		updates = append(updates, firestore.Update{Path: "profile.updatedAt", Value: firestore.ServerTimestamp})
		return tx.Update(ref, updates)
	})

	if status.Code(err) == codes.NotFound {
		return core.ErrUserNotFound
	}

	if err != nil {
		return fmt.Errorf("update user preferences: %w", err)
	}

	return nil
}
