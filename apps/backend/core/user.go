package core

import "context"

type User struct {
	ID                string `json:"id" firestore:"-"`
	Email             string `json:"email" firestore:"email"`
	Name              string `json:"name" firestore:"name"`
	PreferredCurrency string `json:"preferredCurrency" firestore:"preferredCurrency"`
	PreferredLocale   string `json:"preferredLocale" firestore:"preferredLocale"`
}

type UserStore interface {
	GetOrCreate(context.Context, Profile) (User, error)
}
