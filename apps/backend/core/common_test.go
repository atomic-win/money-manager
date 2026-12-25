package core

import "testing"

func TestSpacedOrder(t *testing.T) {
	for _, tc := range []struct {
		index, total int
		want         string
	}{
		{0, 1, "0"},
		{1, 2, "1"},
		{2, 3, "0.2"},
		{1, 11, "0.1"},
		{10, 11, "1"},
		{1, 12, "0.01"},
		{11, 12, "0.11"},
	} {
		if got := SpacedOrder(tc.index, tc.total).String(); got != tc.want {
			t.Errorf("order(%d, %d) = %s, want %s", tc.index, tc.total, got, tc.want)
		}
	}
}
