import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiCheck } from './api-check'
import { fetchProfile, type Profile } from '@/lib/api'

vi.mock('@/lib/api', () => ({ fetchProfile: vi.fn() }))

const profile: Profile = { userId: '01941f29-7c00-7abc-8def-0123456789ab', email: 'alice@example.com', name: 'Alice', preferredCurrency: 'USD', preferredLocale: 'en-US' }

beforeEach(() => vi.resetAllMocks())

it('shows API errors and allows retrying with a verified profile', async () => {
  const user = userEvent.setup()
  const identity = { getIdToken: vi.fn() }
  vi.mocked(fetchProfile).mockRejectedValueOnce(new Error('Network unavailable.'))
  render(<ApiCheck user={identity} />)
  await user.click(screen.getByRole('button', { name: 'Test API connection' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable.')
  vi.mocked(fetchProfile).mockResolvedValueOnce(profile)
  await user.click(screen.getByRole('button', { name: 'Test API connection' }))
  expect(screen.getByText(`API verified user: ${profile.userId} (alice@example.com)`)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('aborts in-flight requests when the signed-in account component unmounts', async () => {
  const user = userEvent.setup()
  let complete: (profile: Profile) => void = () => { throw new Error('No request started') }
  vi.mocked(fetchProfile).mockImplementation(() => new Promise((resolve) => { complete = resolve }))
  const { unmount } = render(<ApiCheck user={{ getIdToken: vi.fn() }} />)
  await user.click(screen.getByRole('button', { name: 'Test API connection' }))
  expect(screen.getByRole('button', { name: 'Calling API...' })).toBeDisabled()
  const signal = vi.mocked(fetchProfile).mock.calls[0]?.[1]
  expect(signal?.aborted).toBe(false)
  unmount()
  expect(signal?.aborted).toBe(true)
  await act(async () => complete(profile))
  expect(screen.queryByText(/API verified user:/)).not.toBeInTheDocument()
})
