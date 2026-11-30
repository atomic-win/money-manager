import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { getFirebaseAuth, useAuthEmulator } from '@/lib/firebase'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ApiCheck } from '@/components/api-check'

export function AuthGate({ children }: { children: (uid: string) => ReactNode }) {
  const [initialization] = useState(() => {
    try {
      return { auth: getFirebaseAuth(), error: null }
    } catch (cause) {
      return { auth: null, error: cause instanceof Error ? cause.message : 'Could not initialize authentication.' }
    }
  })
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(initialization.auth !== null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(initialization.error)

  useEffect(() => {
    if (!initialization.auth) return
    return onAuthStateChanged(initialization.auth, (nextUser) => {
      setUser(nextUser)
      setLoading(false)
      setError(null)
    }, (cause) => {
      setUser(null)
      setLoading(false)
      setError(cause.message)
    })
  }, [initialization.auth])

  async function authenticate() {
    setBusy(true)
    setError(null)
    try {
      const auth = getFirebaseAuth()
      if (user) {
        await signOut(auth)
      } else {
        await signInWithPopup(auth, new GoogleAuthProvider())
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p role="status" className="p-8 text-center">Checking your sign-in...</p>

  return (
    <>
      <section aria-label="Account" className="mx-auto max-w-7xl space-y-4 px-4 pt-8 sm:px-8">
        {useAuthEmulator && <p className="text-sm text-muted-foreground">Local Auth emulator: Google sign-in is simulated.</p>}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {user ? (
            <p className="min-w-0 break-words">Signed in as {user.displayName || user.email || user.uid}</p>
          ) : (
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">Sign in to Money Manager</h1>
              <p className="mt-2 text-muted-foreground">Continue with Google to open your dashboard.</p>
              <p className="mt-2 text-sm text-muted-foreground">Saved workbooks stay in this browser, separately for each account. Re-import any workbook saved before login was added.</p>
            </div>
          )}
          <button type="button" disabled={busy} onClick={authenticate}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
            {busy ? 'Please wait...' : user ? 'Sign out' : 'Continue with Google'}
          </button>
        </div>
        {error && <Alert variant="destructive"><AlertTitle>Authentication error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {user && <ApiCheck key={user.uid} user={user} />}
      </section>
      {user && <Fragment key={user.uid}>{children(user.uid)}</Fragment>}
    </>
  )
}
