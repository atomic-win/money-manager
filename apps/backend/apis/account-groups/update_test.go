package accountgroups_test

import (
	"fmt"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/core"
)

func TestUpdateAccountGroup(t *testing.T) {
	for _, tc := range []struct {
		name, body, wantName, wantOrder string
	}{
		{"rename only", `{"name":"  New Name  "}`, "New Name", ""},
		{"null order omitted", `{"order":null,"name":"Test"}`, "Test", ""},
		{"null name omitted", `{"name":null,"order":0}`, "", "0"},
		{"decimal number", `{"order":0.50000000000000000001}`, "", "0.50000000000000000001"},
		{"numeric exponent", `{"order":5e-1}`, "", "0.5"},
		{"quoted exponent", `{"order":"0.1e-3"}`, "", "0.0001"},
		{"zero order", `{"order":"0"}`, "", "0"},
		{"upper bound", `{"order":"1.000"}`, "", "1"},
		{"high precision", `{"order":"0.000000000000000000001"}`, "", "0.000000000000000000001"},
		{"rename and move together", `{"name":" Cash ","order":"0.7500"}`, "Cash", "0.75"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &accountGroupStoreStub{}
			store.request(t, "PATCH", item, tc.body, "Bearer valid", 204)
			store.assertCall(t, "Update", groupID)

			if (store.name == nil) != (tc.wantName == "") || (store.name != nil && *store.name != tc.wantName) {
				t.Fatalf("expected name %q or nil if omitted", tc.wantName)
			}

			if (store.order == nil) != (tc.wantOrder == "") || (store.order != nil && store.order.String() != tc.wantOrder) {
				t.Fatalf("order = %v, expected %q or nil if omitted", store.order, tc.wantOrder)
			}
		})
	}
}

func TestUpdateAccountGroupInvalidBody(t *testing.T) {
	for _, body := range []string{
		"", `{}`, `null`, `[]`, `{"order":`, `{"name":" ","order":"0"}`,
		`{"order":"0"} {}`, `{"name":"Cash"} invalid`, `{"name":null,"order":null}`,
		`{"order":null}`, `{"name":42}`, `{"order":true}`,
		`{"order":""}`, `{"order":"-0.5"}`, `{"order":"1.000000000000000001"}`,
		`{"order":2e0}`, `{"order":-1e-2}`, `{"order":"NaN"}`, `{"order":"0.5 "}`,
		`{"order":"1e-100000000"}`, `{"order":1e100000000}`,
		`{"name":"Test","id":"other"}`, `{"name":"Test","userId":"other"}`,
	} {
		t.Run(body, func(t *testing.T) {
			store := &accountGroupStoreStub{}
			store.request(t, "PATCH", item, body, "Bearer valid", 400)
		})
	}
}

func TestUpdateAccountGroupStoreErrors(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
	}{
		{"missing group", core.ErrAccountGroupNotFound, 404},
		{"duplicate name", core.ErrAccountGroupNameTaken, 409},
		{"duplicate order", core.ErrAccountGroupOrderTaken, 409},
		{"store failure", storeFailure, 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &accountGroupStoreStub{err: fmt.Errorf("update: %w", tc.err)}
			store.request(t, "PATCH", item, `{"name":"Cash","order":"0.5"}`, "Bearer valid", tc.status)
			store.assertCall(t, "Update", groupID)
		})
	}
}
