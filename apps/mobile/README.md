# Money Manager for Android

This Expo app stores financial data on the device. It does not require the web
dashboard, Go API, or Firebase emulators.

From the repository root, use Node.js 24 and npm:

```sh
npm ci
npm run dev:mobile
```

Press `a` in the Expo terminal to open a connected Android device or emulator.
Run `npm run test:mobile`, `npm run lint:mobile`, and `npm run typecheck:mobile`
from the repository root. Run Expo-specific commands from `apps/mobile`.

## APK delivery

Keep the existing EAS project in `app.json`. For Expo portal builds, connect
the monorepo, select the branch containing this workspace, set the app root to
`apps/mobile`, and use the Android `preview` profile in `eas.json` for an APK.
The profile pins Node.js 24.13.1 to meet the Firebase engine requirements
in the shared npm lockfile.
