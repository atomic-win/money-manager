import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'

export const useAuthEmulator = import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true'

let auth: Auth | undefined

export function getFirebaseAuth(): Auth {
  if (auth) return auth

  const config = useAuthEmulator ? {
    apiKey: 'fake-api-key',
    authDomain: 'demo-money-manager.firebaseapp.com',
    projectId: 'demo-money-manager',
    appId: 'demo-money-manager',
  } : {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }

  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error('Firebase is not configured. For local development, copy .env.example to .env.local and restart Vite. For production, provide the VITE_FIREBASE_* settings.')
  }

  const instance = getAuth(initializeApp(config))
  if (useAuthEmulator) connectAuthEmulator(instance, 'http://127.0.0.1:9099')
  auth = instance
  return auth
}
