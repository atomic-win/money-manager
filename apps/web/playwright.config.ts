import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:4177' },
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 4177 --strictPort',
      env: { VITE_USE_FIREBASE_EMULATOR: 'true', VITE_API_BASE_URL: 'http://127.0.0.1:8181' },
      url: 'http://127.0.0.1:4177',
      reuseExistingServer: false,
    },
    {
      command: 'go run .',
      cwd: '../backend',
      env: {
        PORT: '8181',
        FIREBASE_PROJECT_ID: 'demo-money-manager',
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        ALLOWED_ORIGINS: 'http://127.0.0.1:4177',
      },
      url: 'http://127.0.0.1:8181/api/healthz',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
