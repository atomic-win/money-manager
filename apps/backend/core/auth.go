package core

import (
	"context"
	"errors"
)

var (
	ErrInvalidToken    = errors.New("invalid ID token")
	ErrAuthUnavailable = errors.New("authentication unavailable")
)

type TokenVerifier interface {
	VerifyIDToken(context.Context, string) (context.Context, map[string]any, error)
}
