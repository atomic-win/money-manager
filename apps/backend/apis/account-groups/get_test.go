package accountgroups_test

import (
	"fmt"
	"testing"

	"github.com/atomic-win/money-manager/apps/backend/core"
)

func TestGetAccountGroup(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
	}{
		{"stored group", nil, 200},
		{"missing group", fmt.Errorf("lookup: %w", core.ErrAccountGroupNotFound), 404},
		{"store failure", storeFailure, 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &accountGroupStoreStub{err: tc.err}
			got := store.request(t, "GET", item, "", "Bearer valid", tc.status)
			store.assertCall(t, "Get", groupID)

			if tc.status == 200 {
				assertJSON(t, got, groupJSON)
			}
		})
	}
}
