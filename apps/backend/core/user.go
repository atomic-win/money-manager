package core

import (
	"context"
	"errors"
)

var ErrUserNotFound = errors.New("user profile not found")

type User struct {
	ID                string   `json:"id" firestore:"-"`
	Email             string   `json:"email" firestore:"email"`
	Name              string   `json:"name" firestore:"name"`
	PreferredCurrency Currency `json:"preferredCurrency" firestore:"preferredCurrency"`
	PreferredLocale   Locale   `json:"preferredLocale" firestore:"preferredLocale"`
}

type UserStore interface {
	GetOrCreate(context.Context, Profile) (User, error)
	UpdatePreferences(context.Context, Profile, UserPreferences) error
}
