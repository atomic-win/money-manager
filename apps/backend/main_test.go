package main

import "testing"

func TestHostedAPIRejectsEmulatorConfiguration(t *testing.T) {
	t.Setenv("VERCEL", "1")
	t.Setenv("FIREBASE_PROJECT_ID", "demo-money-manager")
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
	t.Setenv("FIRESTORE_EMULATOR_HOST", "")

	for _, tc := range []struct{ variable, service string }{
		{"FIREBASE_AUTH_EMULATOR_HOST", "Auth"},
		{"FIRESTORE_EMULATOR_HOST", "Firestore"},
	} {
		t.Run(tc.service, func(t *testing.T) {
			t.Setenv(tc.variable, "127.0.0.1:9099")

			if err := run(); err == nil || err.Error() != "the "+tc.service+" emulator must not be configured on Vercel" {
				t.Fatalf("unexpected startup error: %v", err)
			}
		})
	}
}
