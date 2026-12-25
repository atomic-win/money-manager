package users_test

import (
	"context"

	"github.com/atomic-win/money-manager/apps/backend/core"
)

type verifierFunc func(context.Context, string) (map[string]any, error)

type verifiedKey struct{}

func (f verifierFunc) VerifyIDToken(ctx context.Context, token string) (context.Context, map[string]any, error) {
	claims, err := f(ctx, token)
	return context.WithValue(ctx, verifiedKey{}, true), claims, err
}

type userStoreStub struct {
	get               func(context.Context, core.UserID) (core.User, error)
	create            func(context.Context, string, string) (core.User, error)
	updatePreferences func(context.Context, core.UserID, core.Currency, core.Locale) error
}

func (s userStoreStub) Get(ctx context.Context, userID core.UserID) (core.User, error) {
	return s.get(ctx, userID)
}

func (s userStoreStub) Create(ctx context.Context, email, name string) (core.User, error) {
	return s.create(ctx, email, name)
}

func (s userStoreStub) UpdatePreferences(ctx context.Context, userID core.UserID, currency core.Currency, locale core.Locale) error {
	return s.updatePreferences(ctx, userID, currency, locale)
}
