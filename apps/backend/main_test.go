package main

import "testing"

func TestHostedAPIRejectsEmulatorConfiguration(t *testing.T) {
	t.Setenv("VERCEL", "1")
	t.Setenv("FIREBASE_PROJECT_ID", "demo-money-manager")
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
	if err := run(); err == nil || err.Error() != "the Auth emulator must not be configured on Vercel" {
		t.Fatalf("unexpected startup error: %v", err)
	}
}
