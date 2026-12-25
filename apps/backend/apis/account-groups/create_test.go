package accountgroups_test

import (
	"fmt"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/core"
)

func TestCreateAccountGroup(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
	}{
		{"trimmed name", nil, 201},
		{"duplicate name", fmt.Errorf("create: %w", core.ErrAccountGroupNameTaken), 409},
		{"store failure", storeFailure, 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &accountGroupStoreStub{err: tc.err}
			got := store.request(t, "POST", collection, `{"name":"  Savings  "}`, "Bearer valid", tc.status)
			store.assertCall(t, "Create", "")

			if store.name == nil || *store.name != "Savings" {
				t.Fatal("expected trimmed name with original case")
			}

			if tc.status == 201 {
				assertJSON(t, got, groupJSON)
			}
		})
	}
}

func TestCreateAccountGroupInvalidBody(t *testing.T) {
	for _, body := range []string{
		"", `{}`, `null`, `[]`, `{"name":`, `{"name":""}`, `{"name":" "}`,
		`{"name":null}`, `{"name":123}`, `{"name":"Test","order":"0"}`,
		`{"name":"Test","userId":"other"}`, `{"name":"Test","id":"other"}`,
		`{"name":"Test"} {}`, `{"name":"Test"} invalid`,
	} {
		t.Run(body, func(t *testing.T) {
			store := &accountGroupStoreStub{}
			store.request(t, "POST", collection, body, "Bearer valid", 400)
		})
	}
}
