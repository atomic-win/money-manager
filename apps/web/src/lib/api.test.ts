import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchProfile } from './api'

vi.mock('./firebase', () => ({ useAuthEmulator: false }))

const fetchMock = vi.fn()
const user = { getIdToken: vi.fn() }
const profile = { userId: '01941f29-7c00-7abc-8def-0123456789ab', email: 'alice@example.com', name: 'Alice', preferredCurrency: 'USD', preferredLocale: 'en-US' }

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  user.getIdToken.mockReset().mockResolvedValue('fresh-token')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('gets a current token for every request and sends it only in the bearer header', async () => {
  const signal = new AbortController().signal
  fetchMock.mockImplementation(async () => Response.json(profile))
  expect(await fetchProfile(user, signal)).toEqual(profile)
  expect(fetchMock).toHaveBeenCalledWith(new URL('https://api.example.com/api/users/me'), {
    headers: { Authorization: 'Bearer fresh-token' }, signal,
  })
  user.getIdToken.mockResolvedValueOnce('refreshed-token')
  await fetchProfile(user, signal)
  expect(user.getIdToken).toHaveBeenCalledTimes(2)
  expect(fetchMock).toHaveBeenLastCalledWith(new URL('https://api.example.com/api/users/me'), {
    headers: { Authorization: 'Bearer refreshed-token' }, signal,
  })
})

it.each([401, 403, 503])('surfaces HTTP %s instead of returning a profile', async (status) => {
  fetchMock.mockResolvedValue(new Response('API error', { status }))
  await expect(fetchProfile(user, new AbortController().signal)).rejects.toThrow(status === 401 ? 'rejected your session' : `HTTP ${status}`)
})

it.each([
  { ...profile, userId: undefined },
  { ...profile, userId: '01941f29-7c00-4abc-8def-0123456789ab' },
  { ...profile, userId: '01941f29-7c00-7abc-cdef-0123456789ab' },
  { ...profile, email: 123 },
  { ...profile, name: null },
  { ...profile, preferredCurrency: undefined },
  { ...profile, preferredLocale: 123 },
  { ...profile, preferredCurrency: 'EUR' },
  { ...profile, preferredLocale: 'fr-FR' },
  { uid: 'alice', email: 'alice@example.com', name: 'Alice' },
  { message: 'not a profile' },
])('rejects malformed profiles: %j', async (body) => {
  fetchMock.mockResolvedValue(Response.json(body))
  await expect(fetchProfile(user, new AbortController().signal)).rejects.toThrow('invalid profile')
})

it('uses the same origin in production even with a development API override', async () => {
  vi.stubEnv('DEV', false)
  fetchMock.mockResolvedValue(Response.json(profile))

  await fetchProfile(user, new AbortController().signal)
  expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/users/me')
})

it('accepts supported Indian currency and locale preferences', async () => {
  const updated = { ...profile, preferredCurrency: 'INR', preferredLocale: 'en-IN' }
  fetchMock.mockResolvedValue(Response.json(updated))
  expect(await fetchProfile(user, new AbortController().signal)).toEqual(updated)
})
