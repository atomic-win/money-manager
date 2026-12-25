package core

import "github.com/shopspring/decimal"

func SpacedOrder(index, total int) decimal.Decimal {
	if total <= 1 {
		return decimal.Zero
	}

	var exponent int32

	for divisor := uint64(1); divisor < uint64(total-1); divisor *= 10 {
		exponent--
	}

	return decimal.New(int64(index), exponent)
}
