import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api } from '../lib/api'
import { useSubscription } from '../realtime/RealtimeContext'

/** The signed-in student's open waitlist entry (WAITING / OFFERED) or null, kept fresh by notifications. */
export function useWaitlist() {
  const { user, isAdmin } = useAuth()
  const active = Boolean(user) && !isAdmin
  const [entry, setEntry] = useState(null)

  const reload = useCallback(() => {
    if (!active) return
    // On failure keep the last known entry: the next notification or reload corrects it.
    api.waitlist().then(setEntry, () => {})
  }, [active])

  useEffect(() => {
    reload()
  }, [reload])

  useSubscription(
    '/user/queue/notifications',
    (n) => {
      if (n?.type?.startsWith('WAITLIST_') || n?.type === 'RESERVATION_CREATED') reload()
    },
    active,
  )

  return { entry: active ? entry : null, setEntry, reload }
}
