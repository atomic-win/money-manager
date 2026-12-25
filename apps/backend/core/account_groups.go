package core

import (
	"context"
	"errors"
	"time"

	"github.com/shopspring/decimal"
)

var (
	ErrAccountGroupNotFound   = errors.New("account group not found")
	ErrAccountGroupNameTaken  = errors.New("account group name already exists")
	ErrAccountGroupOrderTaken = errors.New("account group order already exists")
)

type AccountGroupID string

type AccountGroup struct {
	AccountGroupID AccountGroupID  `json:"id" firestore:"id"`
	Name           string          `json:"name" firestore:"name"`
	Order          decimal.Decimal `json:"order" firestore:"-"`
	CreatedAt      time.Time       `json:"-" firestore:"createdAt"`
	UpdatedAt      time.Time       `json:"-" firestore:"updatedAt"`
}

type AccountGroupStore interface {
	List(context.Context, UserID) ([]AccountGroup, error)
	Get(context.Context, UserID, AccountGroupID) (AccountGroup, error)
	Create(context.Context, UserID, string) (AccountGroup, error)
	Update(context.Context, UserID, AccountGroupID, *string, *decimal.Decimal) error
	Delete(context.Context, UserID, AccountGroupID) error
}
