import type { User } from 'firebase/auth'
import { useAuthEmulator } from './firebase'

export type Currency = 'USD' | 'INR'
export type Locale = 'en-US' | 'en-IN'

export interface Profile {
  id: string
  email: string
  name: string
  preferredCurrency: Currency
  preferredLocale: Locale
}

function isProfile(data: unknown): data is Profile {
  return typeof data === 'object' && data !== null && 'id' in data && typeof data.id === 'string' && data.id !== ''
    && 'email' in data && typeof data.email === 'string' && 'name' in data && typeof data.name === 'string'
    && 'preferredCurrency' in data && (data.preferredCurrency === 'USD' || data.preferredCurrency === 'INR')
    && 'preferredLocale' in data && (data.preferredLocale === 'en-US' || data.preferredLocale === 'en-IN')
}

export async function fetchProfile(user: Pick<User, 'getIdToken'>, signal: AbortSignal): Promise<Profile> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL || (useAuthEmulator ? 'http://127.0.0.1:8081' : '')
  if (!baseUrl) throw new Error('Set VITE_API_BASE_URL to your Go API origin and restart or rebuild the web app.')
  const endpoint = new URL('/api/users/me', baseUrl)
  const token = await user.getIdToken()
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (response.status === 401) throw new Error('The API rejected your session. Sign out and sign in again.')
  if (!response.ok) throw new Error(`API request failed (HTTP ${response.status}). Check the API configuration and logs.`)
  const data: unknown = await response.json()
  if (!isProfile(data)) {
    throw new Error('The API returned an invalid profile response.')
  }
  return data
}
