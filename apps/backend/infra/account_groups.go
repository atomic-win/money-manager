package infra

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type FirestoreAccountGroups struct {
	users *FirestoreUsers
}

func (s *FirestoreUsers) AccountGroups() *FirestoreAccountGroups {
	return &FirestoreAccountGroups{users: s}
}

func (s *FirestoreAccountGroups) List(ctx context.Context, _ core.UserID) ([]core.AccountGroup, error) {
	groups, err := s.collection(ctx)
	if err != nil {
		return nil, err
	}

	return orderedAccountGroups(groups.Documents(ctx))
}

func (s *FirestoreAccountGroups) Get(ctx context.Context, _ core.UserID, id core.AccountGroupID) (core.AccountGroup, error) {
	groups, err := s.collection(ctx)
	if err != nil {
		return core.AccountGroup{}, err
	}

	return readAccountGroup(groups.Doc(string(id)).Get(ctx))
}

func (s *FirestoreAccountGroups) Create(ctx context.Context, _ core.UserID, name string) (core.AccountGroup, error) {
	groups, err := s.collection(ctx)
	if err != nil {
		return core.AccountGroup{}, err
	}

	id, err := uuid.NewV7()
	if err != nil {
		return core.AccountGroup{}, fmt.Errorf("generate account group ID: %w", err)
	}

	key := accountGroupNameKey(name)
	group := core.AccountGroup{AccountGroupID: core.AccountGroupID(id.String()), Name: name}

	err = s.users.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		if err := checkUnique(tx, groups.Where("nameKey", "==", key), core.ErrAccountGroupNameTaken); err != nil {
			return err
		}

		existing, err := orderedAccountGroups(tx.Documents(groups))
		if err != nil {
			return err
		}

		total := len(existing) + 1
		for i, current := range existing {
			order := core.SpacedOrder(i, total)
			if current.Order.Equal(order) {
				continue
			}

			if err := tx.Update(groups.Doc(string(current.AccountGroupID)), []firestore.Update{
				{Path: "order", Value: order.String()},
				{Path: "updatedAt", Value: firestore.ServerTimestamp},
			}); err != nil {
				return err
			}
		}

		group.Order = core.SpacedOrder(len(existing), total)

		return tx.Create(groups.Doc(id.String()), map[string]any{
			"id":        group.AccountGroupID,
			"name":      name,
			"nameKey":   key,
			"order":     group.Order.String(),
			"createdAt": firestore.ServerTimestamp,
			"updatedAt": firestore.ServerTimestamp,
		})
	})
	if err != nil {
		return core.AccountGroup{}, err
	}

	return group, nil
}

func (s *FirestoreAccountGroups) Update(ctx context.Context, _ core.UserID, id core.AccountGroupID, name *string, order *decimal.Decimal) error {
	groups, err := s.collection(ctx)
	if err != nil {
		return err
	}

	ref := groups.Doc(string(id))

	return s.users.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		group, err := readAccountGroup(tx.Get(ref))
		if err != nil {
			return err
		}

		var updates []firestore.Update

		if name != nil && *name != group.Name {
			key := accountGroupNameKey(*name)
			if key != accountGroupNameKey(group.Name) {
				if err := checkUnique(tx, groups.Where("nameKey", "==", key), core.ErrAccountGroupNameTaken); err != nil {
					return err
				}
			}

			updates = append(updates, firestore.Update{Path: "name", Value: *name}, firestore.Update{Path: "nameKey", Value: key})
		}

		if order != nil && !order.Equal(group.Order) {
			storedOrder := order.String()
			if err := checkUniqueOrder(tx, groups, storedOrder); err != nil {
				return err
			}

			updates = append(updates, firestore.Update{Path: "order", Value: storedOrder})
		}

		if len(updates) == 0 {
			return nil
		}

		updates = append(updates, firestore.Update{Path: "updatedAt", Value: firestore.ServerTimestamp})

		return tx.Update(ref, updates)
	})
}

func (s *FirestoreAccountGroups) Delete(ctx context.Context, _ core.UserID, id core.AccountGroupID) error {
	groups, err := s.collection(ctx)
	if err != nil {
		return err
	}

	ref := groups.Doc(string(id))

	return s.users.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		if _, err := readAccountGroup(tx.Get(ref)); err != nil {
			return err
		}

		return tx.Delete(ref)
	})
}

func (s *FirestoreAccountGroups) collection(ctx context.Context) (*firestore.CollectionRef, error) {
	user, err := s.users.userDocument(ctx)
	if err != nil {
		return nil, err
	}

	return user.Collection("account-groups"), nil
}

// Firestore indexes only the first 1,500 bytes of a string. Compare full orders.
func orderedAccountGroups(iter *firestore.DocumentIterator) ([]core.AccountGroup, error) {
	docs, err := iter.GetAll()
	if err != nil {
		return nil, err
	}

	result := make([]core.AccountGroup, len(docs))
	for i, doc := range docs {
		result[i], err = readAccountGroup(doc, nil)
		if err != nil {
			return nil, err
		}
	}

	slices.SortFunc(result, func(a, b core.AccountGroup) int { return a.Order.Cmp(b.Order) })

	return result, nil
}

func checkUniqueOrder(tx *firestore.Transaction, groups *firestore.CollectionRef, order string) error {
	if len(order) < 1500 {
		return checkUnique(tx, groups.Where("order", "==", order), core.ErrAccountGroupOrderTaken)
	}

	docs, err := tx.Documents(groups.Select("order")).GetAll()
	if err != nil {
		return err
	}

	for _, doc := range docs {
		if doc.Data()["order"] == order {
			return core.ErrAccountGroupOrderTaken
		}
	}

	return nil
}

func readAccountGroup(doc *firestore.DocumentSnapshot, err error) (core.AccountGroup, error) {
	if status.Code(err) == codes.NotFound {
		return core.AccountGroup{}, core.ErrAccountGroupNotFound
	}

	if err != nil {
		return core.AccountGroup{}, err
	}

	var group core.AccountGroup

	if err := doc.DataTo(&group); err != nil {
		return core.AccountGroup{}, fmt.Errorf("decode account group: %w", err)
	}

	raw, err := doc.DataAt("order")
	if err != nil {
		return core.AccountGroup{}, fmt.Errorf("read account group order: %w", err)
	}

	order, ok := raw.(string)
	if !ok {
		return core.AccountGroup{}, fmt.Errorf("expected account group order string, got %T", raw)
	}

	group.Order, err = decimal.NewFromString(order)
	if err != nil {
		return core.AccountGroup{}, fmt.Errorf("decode account group order: %w", err)
	}

	group.AccountGroupID = core.AccountGroupID(doc.Ref.ID)

	return group, nil
}

// Use the smallest rune in each simple-fold cycle to match strings.EqualFold.
func accountGroupNameKey(name string) string {
	return strings.Map(func(r rune) rune {
		key := r
		for next := unicode.SimpleFold(r); next != r; next = unicode.SimpleFold(next) {
			key = min(key, next)
		}

		return key
	}, name)
}

func checkUnique(tx *firestore.Transaction, query firestore.Query, conflict error) error {
	docs, err := tx.Documents(query.Limit(1)).GetAll()
	if err != nil {
		return err
	}

	if len(docs) != 0 {
		return conflict
	}

	return nil
}
