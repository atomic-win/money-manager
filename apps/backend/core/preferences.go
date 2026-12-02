package core

import (
	"encoding/json"
	"errors"
)

type Currency string

const (
	CurrencyUSD Currency = "USD"
	CurrencyINR Currency = "INR"
)

func (c *Currency) UnmarshalJSON(data []byte) error {
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}

	switch Currency(value) {
	case CurrencyUSD, CurrencyINR:
		*c = Currency(value)
		return nil
	default:
		return errors.New("preferredCurrency must be USD or INR")
	}
}

type Locale string

const (
	LocaleENUS Locale = "en-US"
	LocaleENIN Locale = "en-IN"
)

func (l *Locale) UnmarshalJSON(data []byte) error {
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}

	switch Locale(value) {
	case LocaleENUS, LocaleENIN:
		*l = Locale(value)
		return nil
	default:
		return errors.New("preferredLocale must be en-US or en-IN")
	}
}

type UserPreferences struct {
	PreferredCurrency Currency `json:"preferredCurrency,omitempty"`
	PreferredLocale   Locale   `json:"preferredLocale,omitempty"`
}
