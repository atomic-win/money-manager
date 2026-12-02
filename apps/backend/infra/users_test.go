package infra

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
)

func TestFirestoreUsers(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") == "" {
		t.Skip("requires the Firestore emulator")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	store, err := NewFirestoreUsers(ctx, "demo-money-manager", "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := store.Close(); err != nil {
			t.Error(err)
		}
	})

	newProfile := func(t *testing.T) (core.Profile, *firestore.DocumentRef) {
		ref := store.client.Collection("users").NewDoc()
		t.Cleanup(func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()

			if _, err := ref.Delete(ctx); err != nil {
				t.Error(err)
			}
		})

		return core.Profile{UID: ref.ID, Email: "alice@example.com", Name: "Alice"}, ref
	}

	t.Run("creates defaults and preserves stored profile", func(t *testing.T) {
		profile, ref := newProfile(t)
		want := core.User{ID: profile.UID, Email: profile.Email, Name: profile.Name, PreferredCurrency: "USD", PreferredLocale: "en-US"}

		got, err := store.GetOrCreate(ctx, profile)
		if err != nil || got != want {
			t.Fatalf("created user = %+v, error = %v", got, err)
		}

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		var saved core.User
		if err := snapshot.DataTo(&saved); err != nil {
			t.Fatal(err)
		}

		saved.ID = ref.ID
		if saved != want {
			t.Fatalf("persisted user = %+v, want %+v", saved, want)
		}

		want.Email, want.Name = "saved@example.com", "Saved Alice"
		want.PreferredCurrency, want.PreferredLocale = "EUR", "fr-FR"
		if _, err := ref.Set(ctx, want); err != nil {
			t.Fatal(err)
		}

		got, err = store.GetOrCreate(ctx, profile)
		if err != nil || got != want {
			t.Fatalf("existing user = %+v, error = %v; want %+v", got, err, want)
		}
	})

	t.Run("concurrent first requests return the same stored user", func(t *testing.T) {
		profile, ref := newProfile(t)
		var wg sync.WaitGroup
		results := make([]core.User, 8)
		start := make(chan struct{})

		for i := range results {
			wg.Go(func() {
				<-start

				identity := profile
				identity.Name = fmt.Sprintf("Alice %d", i)

				user, err := store.GetOrCreate(ctx, identity)
				if err != nil {
					t.Error(err)
				}

				results[i] = user
			})
		}

		close(start)
		wg.Wait()

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		var saved core.User
		if err := snapshot.DataTo(&saved); err != nil {
			t.Fatal(err)
		}

		saved.ID = ref.ID

		for _, result := range results {
			if result != saved {
				t.Errorf("returned %+v, stored %+v", result, saved)
			}
		}
	})

	t.Run("does not replace malformed documents with defaults", func(t *testing.T) {
		profile, ref := newProfile(t)
		if _, err := ref.Set(ctx, map[string]any{"preferredCurrency": 123}); err != nil {
			t.Fatal(err)
		}

		if _, err := store.GetOrCreate(ctx, profile); err == nil {
			t.Fatal("expected decoding error")
		}
	})

	t.Run("surfaces read failures", func(t *testing.T) {
		profile, _ := newProfile(t)
		ctx, cancel := context.WithCancel(ctx)
		cancel()

		if _, err := store.GetOrCreate(ctx, profile); err == nil {
			t.Fatal("expected canceled request to fail")
		}
	})
}
