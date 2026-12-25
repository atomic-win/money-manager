import { useEffect, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { fetchProfile, type Profile } from '@/lib/api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

export function ApiCheck({ user }: { user: Pick<User, 'getIdToken'> }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function checkApi() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setProfile(null)
    setError(null)
    try {
      const result = await fetchProfile(user, controller.signal)
      if (!controller.signal.aborted) setProfile(result)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(`${cause instanceof Error ? cause.message : 'API request failed.'} Ensure the Go API is running and allows this web origin.`)
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" disabled={loading} onClick={checkApi}
        className="rounded-md border px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
        {loading ? 'Calling API...' : 'Test API connection'}
      </button>
      {profile && <p className="break-all text-sm">API verified user: {profile.userId}{profile.email && ` (${profile.email})`}</p>}
      {error && <Alert variant="destructive"><AlertTitle>API error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    </div>
  )
}
