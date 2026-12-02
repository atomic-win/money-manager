package infra

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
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

		if _, err := store.Get(ctx, profile.UID); !errors.Is(err, core.ErrUserNotFound) {
			t.Fatalf("expected missing profile error, got %v", err)
		}
		if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
			t.Fatalf("Get must not create the profile, got %v", err)
		}

		got, err := store.Create(ctx, profile)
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
		want.PreferredCurrency, want.PreferredLocale = core.CurrencyINR, core.LocaleENIN
		if _, err := ref.Set(ctx, want); err != nil {
			t.Fatal(err)
		}

		if _, err := store.Create(ctx, profile); !errors.Is(err, core.ErrUserAlreadyExists) {
			t.Fatalf("expected existing profile error, got %v", err)
		}

		got, err = store.Get(ctx, profile.UID)
		if err != nil || got != want {
			t.Fatalf("existing user = %+v, error = %v; want %+v", got, err, want)
		}
	})

	t.Run("concurrent creation persists exactly one user", func(t *testing.T) {
		profile, ref := newProfile(t)
		var wg sync.WaitGroup
		results := make([]core.User, 8)
		errorsByRequest := make([]error, len(results))
		start := make(chan struct{})

		for i := range results {
			wg.Go(func() {
				<-start

				identity := profile
				identity.Name = fmt.Sprintf("Alice %d", i)

				results[i], errorsByRequest[i] = store.Create(ctx, identity)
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

		created := 0
		for i, err := range errorsByRequest {
			if err == nil {
				created++
				if results[i] != saved {
					t.Errorf("returned %+v, stored %+v", results[i], saved)
				}
			} else if !errors.Is(err, core.ErrUserAlreadyExists) {
				t.Error(err)
			}
		}
		if created != 1 {
			t.Fatalf("created %d users, want exactly one", created)
		}
	})

	t.Run("does not replace malformed documents with defaults", func(t *testing.T) {
		profile, ref := newProfile(t)
		if _, err := ref.Set(ctx, map[string]any{"preferredCurrency": 123}); err != nil {
			t.Fatal(err)
		}

		if _, err := store.Get(ctx, profile.UID); err == nil {
			t.Fatal("expected decoding error")
		}
	})

	t.Run("surfaces read failures", func(t *testing.T) {
		profile, _ := newProfile(t)
		ctx, cancel := context.WithCancel(ctx)
		cancel()

		if _, err := store.Get(ctx, profile.UID); err == nil {
			t.Fatal("expected canceled request to fail")
		}
		if _, err := store.Create(ctx, profile); err == nil {
			t.Fatal("expected canceled creation to fail")
		}
		if err := store.UpdatePreferences(ctx, profile.UID, core.CurrencyINR, ""); err == nil {
			t.Fatal("expected canceled update to fail")
		}
	})

	t.Run("updates only supplied preferences", func(t *testing.T) {
		profile, ref := newProfile(t)
		want := core.User{ID: profile.UID, Email: "saved@example.com", Name: "Saved Alice", PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS}
		if _, err := ref.Set(ctx, map[string]any{
			"email": want.Email, "name": want.Name, "preferredCurrency": want.PreferredCurrency,
			"preferredLocale": want.PreferredLocale, "extra": "preserve me",
		}); err != nil {
			t.Fatal(err)
		}

		for _, preferences := range []struct {
			currency core.Currency
			locale   core.Locale
		}{
			{currency: core.CurrencyINR},
			{locale: core.LocaleENIN},
			{currency: core.CurrencyUSD, locale: core.LocaleENUS},
		} {
			if err := store.UpdatePreferences(ctx, profile.UID, preferences.currency, preferences.locale); err != nil {
				t.Fatal(err)
			}
			if preferences.currency != "" {
				want.PreferredCurrency = preferences.currency
			}
			if preferences.locale != "" {
				want.PreferredLocale = preferences.locale
			}

			got, err := store.Get(ctx, profile.UID)
			if err != nil || got != want {
				t.Fatalf("updated profile = %+v, error = %v; want %+v", got, err, want)
			}
		}

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if snapshot.Data()["extra"] != "preserve me" {
			t.Fatal("update removed unrelated stored data")
		}
	})

	t.Run("does not create missing profiles", func(t *testing.T) {
		for _, preferences := range []struct {
			currency core.Currency
			locale   core.Locale
		}{
			{currency: core.CurrencyINR},
			{locale: core.LocaleENIN},
			{currency: core.CurrencyINR, locale: core.LocaleENIN},
		} {
			profile, ref := newProfile(t)
			if err := store.UpdatePreferences(ctx, profile.UID, preferences.currency, preferences.locale); !errors.Is(err, core.ErrUserNotFound) {
				t.Fatalf("expected missing profile error, got %v", err)
			}

			if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
				t.Fatalf("update must not create the profile, got %v", err)
			}
		}
	})

	t.Run("concurrent partial updates preserve both changes", func(t *testing.T) {
		profile, _ := newProfile(t)
		if _, err := store.Create(ctx, profile); err != nil {
			t.Fatal(err)
		}

		start := make(chan struct{})
		var wg sync.WaitGroup
		for _, preferences := range []struct {
			currency core.Currency
			locale   core.Locale
		}{
			{currency: core.CurrencyINR},
			{locale: core.LocaleENIN},
		} {
			wg.Go(func() {
				<-start

				if err := store.UpdatePreferences(ctx, profile.UID, preferences.currency, preferences.locale); err != nil {
					t.Error(err)
				}
			})
		}
		close(start)
		wg.Wait()

		got, err := store.Get(ctx, profile.UID)
		want := core.User{ID: profile.UID, Email: profile.Email, Name: profile.Name, PreferredCurrency: core.CurrencyINR, PreferredLocale: core.LocaleENIN}
		if err != nil || got != want {
			t.Fatalf("concurrent update result = %+v, error = %v; want %+v", got, err, want)
		}
	})
}
