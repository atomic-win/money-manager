package infra

import (
	"context"
	"errors"
	"fmt"
	"os"
	"reflect"
	"sync"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func TestFirestoreUsersRequireVerifiedContext(t *testing.T) {
	store := &FirestoreUsers{}
	ctx := context.Background()

	if _, err := store.Get(ctx, ""); err == nil || errors.Is(err, core.ErrUserNotFound) {
		t.Fatalf("expected missing identity to prevent lookup, got %v", err)
	}

	if _, err := store.Create(ctx, "", ""); err == nil {
		t.Fatal("expected missing identity to prevent creation")
	}

	if err := store.UpdatePreferences(ctx, "", core.CurrencyINR, ""); err == nil {
		t.Fatal("expected missing identity to prevent updates")
	}
}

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

	newProfile := func(t *testing.T) (context.Context, core.User, *firestore.DocumentRef) {
		ref := store.client.Collection("users").NewDoc()

		t.Cleanup(func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()

			if _, err := ref.Delete(ctx); err != nil {
				t.Error(err)
			}
		})

		return context.WithValue(ctx, firebaseUIDKey{}, ref.ID), core.User{Email: "alice@example.com", Name: "Alice"}, ref
	}

	t.Run("creates defaults and preserves stored profile", func(t *testing.T) {
		ctx, profile, ref := newProfile(t)
		want := core.User{Email: profile.Email, Name: profile.Name, PreferredCurrency: "USD", PreferredLocale: "en-US"}

		if _, err := store.Get(ctx, ""); !errors.Is(err, core.ErrUserNotFound) {
			t.Fatalf("expected missing profile error, got %v", err)
		}

		if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
			t.Fatalf("Get must not create the profile, got %v", err)
		}

		got, err := store.Create(ctx, profile.Email, profile.Name)

		want.UserID = got.UserID
		if err != nil || got != want {
			t.Fatalf("created user = %+v, error = %v", got, err)
		}

		id, err := uuid.Parse(string(got.UserID))
		if err != nil || id.Version() != 7 || id.Variant() != uuid.RFC4122 {
			t.Fatalf("expected a UUIDv7, got %q", got.UserID)
		}

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		var document struct {
			Profile core.User `firestore:"profile"`
		}

		if err := snapshot.DataTo(&document); err != nil {
			t.Fatal(err)
		}

		saved := document.Profile
		if saved != want {
			t.Fatalf("persisted user = %+v, want %+v", saved, want)
		}

		fields := snapshot.Data()["profile"].(map[string]any)
		if fields["userId"] != string(got.UserID) {
			t.Fatalf("stored userId = %v, want %s", fields["userId"], got.UserID)
		}

		createdAt, createdOK := fields["createdAt"].(time.Time)

		updatedAt, updatedOK := fields["updatedAt"].(time.Time)
		if !createdOK || !updatedOK || createdAt.IsZero() || !createdAt.Equal(updatedAt) {
			t.Fatalf("invalid creation timestamps: %v, %v", fields["createdAt"], fields["updatedAt"])
		}

		if len(snapshot.Data()) != 1 {
			t.Fatalf("expected only the nested profile at the root, got %v", snapshot.Data())
		}

		want.Email, want.Name = "saved@example.com", "Saved Alice"

		want.PreferredCurrency, want.PreferredLocale = core.CurrencyINR, core.LocaleENIN
		if _, err := ref.Update(ctx, []firestore.Update{
			{Path: "profile.email", Value: want.Email},
			{Path: "profile.name", Value: want.Name},
			{Path: "profile.preferredCurrency", Value: want.PreferredCurrency},
			{Path: "profile.preferredLocale", Value: want.PreferredLocale},
			{Path: "profile.updatedAt", Value: firestore.ServerTimestamp},
		}); err != nil {
			t.Fatal(err)
		}

		before, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		if _, err := store.Create(ctx, profile.Email, profile.Name); !errors.Is(err, core.ErrUserAlreadyExists) {
			t.Fatalf("expected existing profile error, got %v", err)
		}

		got, err = store.Get(ctx, "")
		if err != nil || got != want {
			t.Fatalf("existing user = %+v, error = %v; want %+v", got, err, want)
		}

		after, err := ref.Get(ctx)
		if err != nil || !after.UpdateTime.Equal(before.UpdateTime) {
			t.Fatalf("reading or duplicate creation modified the document: %v", err)
		}
	})

	t.Run("concurrent creation persists exactly one user", func(t *testing.T) {
		ctx, profile, ref := newProfile(t)

		var wg sync.WaitGroup

		results := make([]core.User, 8)
		errorsByRequest := make([]error, len(results))
		start := make(chan struct{})

		for i := range results {
			wg.Go(func() {
				<-start

				identity := profile
				identity.Name = fmt.Sprintf("Alice %d", i)

				results[i], errorsByRequest[i] = store.Create(ctx, identity.Email, identity.Name)
			})
		}

		close(start)
		wg.Wait()

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		var document struct {
			Profile core.User `firestore:"profile"`
		}

		if err := snapshot.DataTo(&document); err != nil {
			t.Fatal(err)
		}

		saved := document.Profile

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

	t.Run("rejects a non-v7 user ID", func(t *testing.T) {
		ctx, _, ref := newProfile(t)
		if _, err := ref.Set(ctx, map[string]any{"profile": map[string]any{"userId": uuid.NewString()}}); err != nil {
			t.Fatal(err)
		}

		if _, err := store.Get(ctx, ""); err == nil || errors.Is(err, core.ErrUserNotFound) {
			t.Fatalf("expected invalid profile error, got %v", err)
		}
	})

	t.Run("does not replace malformed documents with defaults", func(t *testing.T) {
		ctx, _, ref := newProfile(t)
		if _, err := ref.Set(ctx, map[string]any{"profile": map[string]any{"preferredCurrency": 123}}); err != nil {
			t.Fatal(err)
		}

		if _, err := store.Get(ctx, ""); err == nil {
			t.Fatal("expected decoding error")
		}

		if err := store.UpdatePreferences(ctx, "", core.CurrencyINR, ""); err == nil {
			t.Fatal("expected malformed profile to reject updates")
		}
	})

	t.Run("surfaces read failures", func(t *testing.T) {
		ctx, profile, _ := newProfile(t)
		ctx, cancel := context.WithCancel(ctx)
		cancel()

		if _, err := store.Get(ctx, ""); err == nil {
			t.Fatal("expected canceled request to fail")
		}

		if _, err := store.Create(ctx, profile.Email, profile.Name); err == nil {
			t.Fatal("expected canceled creation to fail")
		}

		if err := store.UpdatePreferences(ctx, "", core.CurrencyINR, ""); err == nil {
			t.Fatal("expected canceled update to fail")
		}
	})

	t.Run("updates only supplied preferences", func(t *testing.T) {
		ctx, _, ref := newProfile(t)
		want := core.User{UserID: "01941f29-7c00-7abc-8def-0123456789ab", Email: "saved@example.com", Name: "Saved Alice", PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS}
		initialTime := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)

		accounts := []any{map[string]any{"id": "account-1", "createdAt": initialTime, "updatedAt": initialTime}}
		if _, err := ref.Set(ctx, map[string]any{
			"profile": map[string]any{
				"userId": want.UserID,
				"email":  want.Email, "name": want.Name, "preferredCurrency": want.PreferredCurrency,
				"preferredLocale": want.PreferredLocale, "extra": "preserve me",
				"createdAt": initialTime, "updatedAt": initialTime,
			},
			"accounts": accounts,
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
			{currency: core.CurrencyINR, locale: core.LocaleENUS},
			{currency: core.CurrencyINR, locale: core.LocaleENIN},
		} {
			if err := store.UpdatePreferences(ctx, "", preferences.currency, preferences.locale); err != nil {
				t.Fatal(err)
			}

			if preferences.currency != "" {
				want.PreferredCurrency = preferences.currency
			}

			if preferences.locale != "" {
				want.PreferredLocale = preferences.locale
			}

			got, err := store.Get(ctx, "")
			if err != nil || got != want {
				t.Fatalf("updated profile = %+v, error = %v; want %+v", got, err, want)
			}

			snapshot, err := ref.Get(ctx)
			if err != nil {
				t.Fatal(err)
			}

			fields := snapshot.Data()["profile"].(map[string]any)
			createdAt, createdOK := fields["createdAt"].(time.Time)

			updatedAt, updatedOK := fields["updatedAt"].(time.Time)
			if !createdOK || !updatedOK || !createdAt.Equal(initialTime) || !updatedAt.After(initialTime) {
				t.Fatalf("update must preserve createdAt and advance updatedAt: %v", fields)
			}
		}

		snapshot, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		if snapshot.Data()["profile"].(map[string]any)["extra"] != "preserve me" || !reflect.DeepEqual(snapshot.Data()["accounts"], accounts) {
			t.Fatal("update removed unrelated stored data")
		}

		if _, ok := snapshot.Data()["updatedAt"]; ok {
			t.Fatal("timestamps belong to entries, not the containing user document")
		}
	})

	t.Run("unchanged preferences do not write or refresh timestamps", func(t *testing.T) {
		ctx, profile, ref := newProfile(t)

		initialTime := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)
		if _, err := ref.Set(ctx, map[string]any{
			"profile": map[string]any{
				"userId": "01941f29-7c00-7abc-8def-0123456789ab",
				"email":  profile.Email, "name": profile.Name,
				"preferredCurrency": core.CurrencyUSD, "preferredLocale": core.LocaleENUS,
				"createdAt": initialTime, "updatedAt": initialTime,
			},
		}); err != nil {
			t.Fatal(err)
		}

		before, err := ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		for _, preferences := range []struct {
			currency core.Currency
			locale   core.Locale
		}{
			{currency: core.CurrencyUSD},
			{locale: core.LocaleENUS},
			{currency: core.CurrencyUSD, locale: core.LocaleENUS},
		} {
			if err := store.UpdatePreferences(ctx, "", preferences.currency, preferences.locale); err != nil {
				t.Fatal(err)
			}

			after, err := ref.Get(ctx)
			if err != nil {
				t.Fatal(err)
			}

			if !after.UpdateTime.Equal(before.UpdateTime) || !reflect.DeepEqual(after.Data(), before.Data()) {
				t.Fatal("an unchanged preference request must not write or change timestamps")
			}
		}
	})

	t.Run("creates only the profile field in an existing user document without migrating flat data", func(t *testing.T) {
		ctx, profile, ref := newProfile(t)

		original := map[string]any{"email": "legacy@example.com", "preferredCurrency": "INR", "accounts": []any{}}
		if _, err := ref.Set(ctx, original); err != nil {
			t.Fatal(err)
		}

		if _, err := store.Get(ctx, ""); !errors.Is(err, core.ErrUserNotFound) {
			t.Fatalf("expected missing nested profile, got %v", err)
		}

		if err := store.UpdatePreferences(ctx, "", core.CurrencyINR, ""); !errors.Is(err, core.ErrUserNotFound) {
			t.Fatalf("PATCH must not create a missing profile field, got %v", err)
		}

		snapshot, err := ref.Get(ctx)
		if err != nil || !reflect.DeepEqual(snapshot.Data(), original) {
			t.Fatalf("read or PATCH modified a profile-less user document: %v", err)
		}

		want := core.User{Email: profile.Email, Name: profile.Name, PreferredCurrency: core.CurrencyUSD, PreferredLocale: core.LocaleENUS}
		got, err := store.Create(ctx, profile.Email, profile.Name)

		want.UserID = got.UserID
		if err != nil || got != want {
			t.Fatalf("profile was not initialized from identity and defaults: %+v, %v", got, err)
		}

		if got, err := store.Get(ctx, ""); err != nil || got != want {
			t.Fatalf("nested profile was not persisted: %+v, %v", got, err)
		}

		snapshot, err = ref.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		for key, value := range original {
			if !reflect.DeepEqual(snapshot.Data()[key], value) {
				t.Errorf("creation changed sibling field %q", key)
			}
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
			ctx, _, ref := newProfile(t)
			if err := store.UpdatePreferences(ctx, "", preferences.currency, preferences.locale); !errors.Is(err, core.ErrUserNotFound) {
				t.Fatalf("expected missing profile error, got %v", err)
			}

			if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
				t.Fatalf("update must not create the profile, got %v", err)
			}
		}
	})

	t.Run("concurrent partial updates preserve both changes", func(t *testing.T) {
		ctx, profile, _ := newProfile(t)

		created, err := store.Create(ctx, profile.Email, profile.Name)
		if err != nil {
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

				if err := store.UpdatePreferences(ctx, "", preferences.currency, preferences.locale); err != nil {
					t.Error(err)
				}
			})
		}

		close(start)
		wg.Wait()

		got, err := store.Get(ctx, "")

		want := core.User{UserID: created.UserID, Email: profile.Email, Name: profile.Name, PreferredCurrency: core.CurrencyINR, PreferredLocale: core.LocaleENIN}
		if err != nil || got != want {
			t.Fatalf("concurrent update result = %+v, error = %v; want %+v", got, err, want)
		}
	})
}
