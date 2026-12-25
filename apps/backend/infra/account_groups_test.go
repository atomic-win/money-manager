package infra

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/atomic-win/money-manager/apps/backend/apis/router"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type accountGroupVerifier string

func (uid accountGroupVerifier) VerifyIDToken(ctx context.Context, _ string) (context.Context, map[string]any, error) {
	return context.WithValue(ctx, firebaseUIDKey{}, string(uid)), map[string]any{"userId": ""}, nil
}

func TestAccountGroupNameKey(t *testing.T) {
	if accountGroupNameKey("BanK") != accountGroupNameKey("bank") {
		t.Fatal("equivalent Unicode names must share a lookup key")
	}
}

func TestAccountGroups(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") == "" {
		t.Skip("requires the Firestore emulator")
	}

	ctx := t.Context()

	store, err := NewFirestoreUsers(ctx, "demo-money-manager", "")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	ref := store.client.Collection("users").NewDoc()
	groups := ref.Collection("account-groups")

	defer func() {
		docs, err := groups.Documents(ctx).GetAll()
		if err != nil {
			t.Error(err)
		}

		for _, doc := range docs {
			if _, err := doc.Ref.Delete(ctx); err != nil {
				t.Error(err)
			}
		}

		if _, err := ref.Delete(ctx); err != nil {
			t.Error(err)
		}
	}()

	accountGroupStore := store.AccountGroups()
	handler := router.New(accountGroupVerifier(ref.ID), store, accountGroupStore, nil)
	request := func(method, path, body string, want int) string {
		t.Helper()

		req := httptest.NewRequest(method, "/api/account-groups"+path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer test")

		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)

		if res.Code != want || (want == 204 && res.Body.Len() != 0) {
			t.Fatalf("%s %s: got %d %s, want %d", method, path, res.Code, res.Body, want)
		}

		return res.Body.String()
	}
	snapshot := func(doc *firestore.DocumentRef) *firestore.DocumentSnapshot {
		t.Helper()

		snap, err := doc.Get(ctx)
		if err != nil {
			t.Fatal(err)
		}

		return snap
	}

	const (
		zero = "0"
		one  = "1"
	)

	type responseGroup struct {
		AccountGroupID core.AccountGroupID `json:"id"`
		Name           string              `json:"name"`
		Order          string              `json:"order"`
	}

	create := func(name string, order string) responseGroup {
		t.Helper()

		body := request("POST", "", `{"name":"`+name+`"}`, 201)

		var accountGroup responseGroup

		if err := json.Unmarshal([]byte(body), &accountGroup); err != nil {
			t.Fatal(err)
		}

		var fields map[string]any

		if err := json.Unmarshal([]byte(body), &fields); err != nil || len(fields) != 3 || fields["id"] != string(accountGroup.AccountGroupID) {
			t.Fatalf("unexpected response fields: %s", body)
		}

		id, err := uuid.Parse(string(accountGroup.AccountGroupID))
		if err != nil || id.Version() != 7 || accountGroup.Order != order || accountGroup.Name != strings.TrimSpace(name) {
			t.Fatalf("unexpected group: %s", body)
		}

		return accountGroup
	}

	if got := request("GET", "", "", 200); got != "[]" {
		t.Fatalf("initial list = %s", got)
	}

	missing := "/01941f29-7c00-7abc-8def-0123456789ab"
	request("GET", missing, "", 404)
	request("DELETE", missing, "", 404)
	request("PATCH", missing, `{"name":"Missing"}`, 404)

	if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
		t.Fatalf("missing group operations must not write: %v", err)
	}

	first := create("  Cash  ", zero)
	second := create("Banks", one)
	third := create("Cards", "0.2")
	second.Order = "0.1"
	path := "/" + string(first.AccountGroupID)

	if _, err := ref.Get(ctx); status.Code(err) != codes.NotFound {
		t.Fatalf("creating account groups must not create a parent document: %v", err)
	}

	firstRef := groups.Doc(string(first.AccountGroupID))
	before := snapshot(firstRef)

	if _, err := ref.Collection("metadata").Doc("account-groups").Get(ctx); status.Code(err) != codes.NotFound {
		t.Fatalf("unexpected account group metadata: %v", err)
	}

	initial := before.Data()
	if initial["id"] != string(first.AccountGroupID) {
		t.Fatalf("unexpected stored account group ID: %v", initial)
	}

	created := initial["createdAt"].(time.Time)
	if created.IsZero() || initial["updatedAt"] != created {
		t.Fatalf("invalid initial timestamps: %v", initial)
	}

	stored, err := readAccountGroup(before, nil)
	if err != nil || !stored.CreatedAt.Equal(created) || !stored.UpdatedAt.Equal(created) {
		t.Fatalf("unexpected decoded timestamps: %+v, %v", stored, err)
	}

	request("POST", "", `{"name":" caSH "}`, 409)
	request("PATCH", path, `{"name":" BANKS ","order":"0.75"}`, 409)
	request("PATCH", path, `{"name":"Wallet","order":"0.2"}`, 409)
	request("PATCH", path, `{"name":" Cash ","order":"0"}`, 204)

	if !snapshot(firstRef).UpdateTime.Equal(before.UpdateTime) {
		t.Fatal("conflicts, invalid updates and no-ops must not write")
	}

	secondRef := groups.Doc(string(second.AccountGroupID))
	thirdRef := groups.Doc(string(third.AccountGroupID))
	secondBefore := snapshot(secondRef)
	thirdBefore := snapshot(thirdRef)

	request("PATCH", path, `{"name":" Wallet ","order":"0.150000000000000000001"}`, 204)

	first.Name, first.Order = "Wallet", "0.150000000000000000001"

	var accountGroups []responseGroup

	if err := json.Unmarshal([]byte(request("GET", "", "", 200)), &accountGroups); err != nil || !reflect.DeepEqual(accountGroups, []responseGroup{second, first, third}) {
		t.Fatalf("unexpected order: %+v, %v", accountGroups, err)
	}

	moved := snapshot(firstRef).Data()
	if moved["createdAt"] != created || !moved["updatedAt"].(time.Time).After(created) || moved["order"] != first.Order {
		t.Fatalf("unexpected persisted move: %v", moved)
	}

	request("PATCH", path, `{"order":"0.10"}`, 409)
	request("PATCH", path, `{"name":null,"order":1.5e-1}`, 204)

	request("PATCH", path, `{"name":"wallet"}`, 204)

	if !snapshot(secondRef).UpdateTime.Equal(secondBefore.UpdateTime) || !snapshot(thirdRef).UpdateTime.Equal(thirdBefore.UpdateTime) {
		t.Fatal("reordering or renaming wrote an unrelated account group")
	}

	if got := request("GET", path, "", 200); !strings.Contains(got, `"name":"wallet"`) || !strings.Contains(got, `"order":"0.15"`) {
		t.Fatalf("unexpected group: %s", got)
	}

	fourth := create("Investments", "0.3")
	second.Order = zero
	first.Name, first.Order = "wallet", "0.1"

	third.Order = "0.2"
	if err := json.Unmarshal([]byte(request("GET", "", "", 200)), &accountGroups); err != nil || !reflect.DeepEqual(accountGroups, []responseGroup{second, first, third, fourth}) {
		t.Fatalf("incorrect spacing after append: %+v, %v", accountGroups, err)
	}

	thirdBefore = snapshot(thirdRef)

	request("DELETE", "/"+string(fourth.AccountGroupID), "", 204)

	if _, err := ref.Set(ctx, map[string]any{
		"accounts": []any{map[string]any{"accountGroupId": first.AccountGroupID}},
		"profile":  map[string]any{"name": "Alice"},
	}, firestore.MergeAll); err != nil {
		t.Fatal(err)
	}

	unchanged := snapshot(firstRef)

	request("DELETE", "/"+string(second.AccountGroupID), "", 204)

	if !snapshot(firstRef).UpdateTime.Equal(unchanged.UpdateTime) || !snapshot(thirdRef).UpdateTime.Equal(thirdBefore.UpdateTime) {
		t.Fatal("deletion wrote an unrelated account group")
	}

	if got := request("GET", "/"+string(third.AccountGroupID), "", 200); !strings.Contains(got, `"order":"0.2"`) {
		t.Fatalf("deletion changed the remaining order: %s", got)
	}

	request("DELETE", path, "", 204)
	request("GET", path, "", 404)

	if got := snapshot(ref).Data()["accounts"]; !reflect.DeepEqual(got, []any{map[string]any{"accountGroupId": string(first.AccountGroupID)}}) {
		t.Fatalf("group deletion changed sibling accounts: %v", got)
	}

	request("DELETE", "/"+string(third.AccountGroupID), "", 204)

	if request("GET", "", "", 200) != "[]" || snapshot(ref).Data()["profile"].(map[string]any)["name"] != "Alice" {
		t.Fatal("deleting last group must preserve profile and leave an empty list")
	}

	verified := context.WithValue(ctx, firebaseUIDKey{}, ref.ID)
	results := make(chan error, 2)

	start := make(chan struct{})

	for _, name := range []string{"Left", "Right"} {
		go func() {
			<-start

			_, err := accountGroupStore.Create(verified, "", name)
			results <- err
		}()
	}

	close(start)

	if err := errors.Join(<-results, <-results); err != nil {
		t.Fatal(err)
	}

	pair, err := accountGroupStore.List(verified, "")
	if err != nil || len(pair) != 2 || !pair[0].Order.IsZero() || !pair[1].Order.Equal(decimal.NewFromInt(1)) {
		t.Fatalf("concurrent append: %+v, %v", pair, err)
	}

	left, right := pair[0], pair[1]
	prefix := "0." + strings.Repeat("0", 1500)
	leftPath := "/" + string(left.AccountGroupID)
	rightPath := "/" + string(right.AccountGroupID)

	request("PATCH", leftPath, `{"order":"`+prefix+`2"}`, 204)
	request("PATCH", rightPath, `{"order":"`+prefix+`2"}`, 409)
	request("PATCH", rightPath, `{"order":"`+prefix+`1"}`, 204)

	if err := json.Unmarshal([]byte(request("GET", "", "", 200)), &accountGroups); err != nil || len(accountGroups) != 2 || accountGroups[0].Order != prefix+"1" || accountGroups[1].Order != prefix+"2" {
		t.Fatal("orders with a shared index prefix must retain full precision")
	}

	for _, id := range []core.AccountGroupID{left.AccountGroupID, right.AccountGroupID} {
		go func() {
			order := decimal.RequireFromString("0.75")
			results <- accountGroupStore.Update(verified, "", id, nil, &order)
		}()
	}

	x, y := <-results, <-results
	if (x == nil) == (y == nil) || !errors.Is(errors.Join(x, y), core.ErrAccountGroupOrderTaken) {
		t.Fatalf("expected one order conflict, got %v and %v", x, y)
	}

	for _, name := range []string{"Cash", "CASH"} {
		go func() {
			_, err := accountGroupStore.Create(verified, "", name)
			results <- err
		}()
	}

	a, b := <-results, <-results
	if (a == nil) == (b == nil) || !errors.Is(errors.Join(a, b), core.ErrAccountGroupNameTaken) {
		t.Fatalf("expected one success and one conflict, got %v and %v", a, b)
	}
}
