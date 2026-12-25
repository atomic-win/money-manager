package accountgroups_test

import (
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/shopspring/decimal"
)

func TestListAccountGroups(t *testing.T) {
	first := core.AccountGroup{
		AccountGroupID: "01941f29-7c00-7abc-8def-0123456789ff",
		Name:           "Wallet",
		Order:          decimal.Zero,
	}
	for _, tc := range []struct {
		name   string
		groups []core.AccountGroup
		want   string
	}{
		{"empty array", []core.AccountGroup{}, "[]"},
		{"ordered without audit fields", []core.AccountGroup{first, savedGroup()}, `[{"id":"01941f29-7c00-7abc-8def-0123456789ff","name":"Wallet","order":"0"},` + groupJSON + `]`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &accountGroupStoreStub{groups: tc.groups}
			got := store.request(t, "GET", collection, "", "Bearer valid", 200)
			store.assertCall(t, "List", "")
			assertJSON(t, got, tc.want)
		})
	}
}

func TestListAccountGroupsStoreFailure(t *testing.T) {
	store := &accountGroupStoreStub{err: storeFailure}
	store.request(t, "GET", collection, "", "Bearer valid", 503)
	store.assertCall(t, "List", "")
}
