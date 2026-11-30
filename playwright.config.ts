import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:4177' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4177 --strictPort',
    env: { VITE_USE_FIREBASE_EMULATOR: 'true' },
    url: 'http://127.0.0.1:4177',
    reuseExistingServer: false,
  },
})
