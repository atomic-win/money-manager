package core

import (
	"context"
	"errors"
)

var (
	ErrUserNotFound      = errors.New("user profile not found")
	ErrUserAlreadyExists = errors.New("user profile already exists")
)

type UserID string

type User struct {
	ID                UserID   `json:"id" firestore:"-"`
	Email             string   `json:"email" firestore:"email"`
	Name              string   `json:"name" firestore:"name"`
	PreferredCurrency Currency `json:"preferredCurrency" firestore:"preferredCurrency"`
	PreferredLocale   Locale   `json:"preferredLocale" firestore:"preferredLocale"`
}

type UserStore interface {
	Get(context.Context, UserID) (User, error)
	Create(context.Context, Profile) (User, error)

	// Empty currency or locale leaves that preference unchanged.
	UpdatePreferences(context.Context, UserID, Currency, Locale) error
}
