import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { AuthGate } from './auth-gate'

interface TestUser { uid: string; email: string; displayName: string | null }

const mocks = vi.hoisted(() => ({
  observe: vi.fn(),
  unsubscribe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  getAuth: vi.fn(() => ({})),
}))

vi.mock('@/lib/firebase', () => ({ getFirebaseAuth: mocks.getAuth, useAuthEmulator: true }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: mocks.observe,
  signInWithPopup: mocks.login,
  signOut: mocks.logout,
  GoogleAuthProvider: class {},
}))

let updateUser: (user: TestUser | null) => void
let failObserver: (error: Error) => void

beforeEach(() => {
  vi.clearAllMocks()
  mocks.observe.mockImplementation((_auth, next, error) => {
    updateUser = next
    failObserver = error
    return mocks.unsubscribe
  })
  mocks.login.mockResolvedValue(undefined)
  mocks.logout.mockImplementation(async () => updateUser(null))
})

function Dashboard({ uid }: { uid: string }) {
  const [value, setValue] = useState('')
  return <label>{uid}<input aria-label="Private draft" value={value} onChange={(event) => setValue(event.target.value)} /></label>
}

it('waits for auth, signs in, and unmounts private content on logout', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<AuthGate>{(uid) => <Dashboard uid={uid} />}</AuthGate>)
  expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in')
  expect(screen.queryByLabelText('Private draft')).not.toBeInTheDocument()
  act(() => updateUser(null))
  await user.click(screen.getByRole('button', { name: 'Continue with Google' }))
  expect(mocks.login).toHaveBeenCalledOnce()
  act(() => updateUser({ uid: 'alice', email: 'alice@example.com', displayName: null }))
  expect(screen.getByText('Signed in as alice@example.com')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Private draft'), 'Private data')
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(mocks.logout).toHaveBeenCalledOnce()
  expect(screen.queryByLabelText('Private draft')).not.toBeInTheDocument()
  unmount()
  expect(mocks.unsubscribe).toHaveBeenCalledOnce()
})

it('resets dashboard state when the account changes without an intermediate logout', async () => {
  const user = userEvent.setup()
  render(<AuthGate>{(uid) => <Dashboard uid={uid} />}</AuthGate>)
  act(() => updateUser({ uid: 'alice', email: 'alice@example.com', displayName: null }))
  await user.type(screen.getByLabelText('Private draft'), 'Alice only')
  act(() => updateUser({ uid: 'bob', email: 'bob@example.com', displayName: null }))
  expect(screen.getByLabelText('Private draft')).toHaveValue('')
  expect(screen.queryByText('alice')).not.toBeInTheDocument()
})

it('shows login and logout failures and allows retrying', async () => {
  const user = userEvent.setup()
  render(<AuthGate>{(uid) => <Dashboard uid={uid} />}</AuthGate>)
  act(() => updateUser(null))
  mocks.login.mockRejectedValueOnce(new Error('Popup was closed.'))
  await user.click(screen.getByRole('button', { name: 'Continue with Google' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Popup was closed.')
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Continue with Google' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  act(() => updateUser({ uid: 'alice', email: 'alice@example.com', displayName: 'Alice' }))
  mocks.logout.mockRejectedValueOnce(new Error('Sign out failed.'))
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Sign out failed.')
  expect(screen.getByLabelText('Private draft')).toBeInTheDocument()
})

it('hides private content if observing authentication fails', () => {
  render(<AuthGate>{(uid) => <Dashboard uid={uid} />}</AuthGate>)
  act(() => updateUser({ uid: 'alice', email: 'alice@example.com', displayName: null }))
  act(() => failObserver(new Error('Session unavailable.')))
  expect(screen.queryByLabelText('Private draft')).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Session unavailable.')
})

it('shows configuration errors instead of leaving a loading screen', () => {
  mocks.getAuth.mockImplementationOnce(() => { throw new Error('Firebase is not configured.') })
  render(<AuthGate>{(uid) => <Dashboard uid={uid} />}</AuthGate>)
  expect(screen.getByRole('alert')).toHaveTextContent('Firebase is not configured.')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(mocks.observe).not.toHaveBeenCalled()
})
