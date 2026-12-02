package core

import (
	"context"
	"errors"
)

var (
	ErrInvalidToken    = errors.New("invalid ID token")
	ErrAuthUnavailable = errors.New("authentication unavailable")
)

type Profile struct {
	UID   UserID `json:"uid"`
	Email string `json:"email,omitempty"`
	Name  string `json:"name,omitempty"`
}

type TokenVerifier interface {
	VerifyIDToken(context.Context, string) (Profile, error)
}
