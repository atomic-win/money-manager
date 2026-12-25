package accountgroups_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/atomic-win/money-manager/apps/backend/apis/router"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/shopspring/decimal"
)

const (
	collection = "/api/account-groups"
	groupID    = "01941f29-7c00-7abc-8def-0123456789ab"
	item       = collection + "/" + groupID
	userID     = "01941f29-7c00-7abc-8def-0123456789ac"
	groupJSON  = `{"id":"` + groupID + `","name":"Savings","order":"0.123456789012345678901"}`
)

var storeFailure = errors.New("private database details")

type (
	verifiedKey  struct{}
	testVerifier struct{}
)

func (testVerifier) VerifyIDToken(ctx context.Context, token string) (context.Context, map[string]any, error) {
	if token != "valid" {
		return ctx, nil, core.ErrInvalidToken
	}

	return context.WithValue(ctx, verifiedKey{}, true), map[string]any{"userId": userID}, nil
}

type accountGroupStoreStub struct {
	calls    int
	method   string
	verified bool
	userID   core.UserID
	id       core.AccountGroupID
	name     *string
	order    *decimal.Decimal
	groups   []core.AccountGroup
	err      error
}

func (s *accountGroupStoreStub) record(ctx context.Context, method string, uid core.UserID, id core.AccountGroupID) {
	s.calls++
	s.method = method
	s.verified = ctx.Value(verifiedKey{}) == true
	s.userID = uid
	s.id = id
}

func (s *accountGroupStoreStub) List(ctx context.Context, uid core.UserID) ([]core.AccountGroup, error) {
	s.record(ctx, "List", uid, "")
	return s.groups, s.err
}

func (s *accountGroupStoreStub) Get(ctx context.Context, uid core.UserID, id core.AccountGroupID) (core.AccountGroup, error) {
	s.record(ctx, "Get", uid, id)
	return savedGroup(), s.err
}

func (s *accountGroupStoreStub) Create(ctx context.Context, uid core.UserID, name string) (core.AccountGroup, error) {
	s.record(ctx, "Create", uid, "")
	s.name = &name

	return savedGroup(), s.err
}

func (s *accountGroupStoreStub) Update(ctx context.Context, uid core.UserID, id core.AccountGroupID, name *string, order *decimal.Decimal) error {
	s.record(ctx, "Update", uid, id)
	s.name, s.order = name, order

	return s.err
}

func (s *accountGroupStoreStub) Delete(ctx context.Context, uid core.UserID, id core.AccountGroupID) error {
	s.record(ctx, "Delete", uid, id)
	return s.err
}

func savedGroup() core.AccountGroup {
	return core.AccountGroup{
		AccountGroupID: groupID,
		Name:           "Savings",
		Order:          decimal.RequireFromString("0.123456789012345678901"),
		CreatedAt:      time.Unix(100, 0),
		UpdatedAt:      time.Unix(200, 0),
	}
}

func (s *accountGroupStoreStub) request(t *testing.T, method, path, body, auth string, status int) string {
	t.Helper()

	req := httptest.NewRequest(method, path+"?userId=other&accountGroupId=other", strings.NewReader(body))
	req.Header.Set("Authorization", auth)

	res := httptest.NewRecorder()
	router.New(testVerifier{}, nil, s, nil).ServeHTTP(res, req)

	if res.Code != status || res.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("%s %s: got %d %s, want %d and no-store", method, path, res.Code, res.Body, status)
	}

	if status == http.StatusNoContent && res.Body.Len() != 0 {
		t.Fatalf("expected empty response, got %s", res.Body)
	}

	if status == http.StatusUnauthorized && res.Header().Get("WWW-Authenticate") != "Bearer" {
		t.Fatal("missing bearer challenge")
	}

	if status >= 400 {
		var failure struct {
			Error string `json:"error"`
		}

		if json.Unmarshal(res.Body.Bytes(), &failure) != nil || failure.Error == "" || strings.Contains(res.Body.String(), storeFailure.Error()) {
			t.Fatalf("unexpected error response: %s", res.Body)
		}
	}

	if (status == 400 || status == 401) && s.calls != 0 {
		t.Fatalf("rejected request reached storage: %s", s.method)
	}

	return res.Body.String()
}

func (s *accountGroupStoreStub) assertCall(t *testing.T, method string, id core.AccountGroupID) {
	t.Helper()

	if s.calls != 1 || !s.verified || s.method != method || s.userID != userID || s.id != id {
		t.Fatalf("expected one verified %s call for %q, got %+v", method, id, s)
	}
}

func assertJSON(t *testing.T, got, want string) {
	t.Helper()

	var actual, expected any

	if json.Unmarshal([]byte(got), &actual) != nil || json.Unmarshal([]byte(want), &expected) != nil || !reflect.DeepEqual(actual, expected) {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func TestAccountGroupAuthentication(t *testing.T) {
	for _, tc := range []struct{ method, path, body string }{
		{"GET", collection, ""},
		{"GET", item, ""},
		{"POST", collection, `{"name":"Savings"}`},
		{"PATCH", item, `{"order":"0"}`},
		{"DELETE", item, ""},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			for _, auth := range []string{"", "Bearer invalid"} {
				store := &accountGroupStoreStub{}
				store.request(t, tc.method, tc.path, tc.body, auth, 401)
			}
		})
	}
}

func TestInvalidAccountGroupID(t *testing.T) {
	for _, id := range []string{"invalid", strings.ToUpper(groupID), "01941f29-7c00-4abc-8def-0123456789ab", "01941f29-7c00-7abc-cdef-0123456789ab"} {
		for _, method := range []string{"GET", "PATCH", "DELETE"} {
			t.Run(method+" "+id, func(t *testing.T) {
				store := &accountGroupStoreStub{}
				store.request(t, method, collection+"/"+id, `{"name":"Savings"}`, "Bearer valid", 400)
			})
		}
	}
}
