import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { apiRequest, listenForSessionChanges } from '../../services/api-client'
import { meKey, useCurrentUser } from './api'

export function SessionEvents() {
  const client = useQueryClient()
  useEffect(() => listenForSessionChanges(change => {
    if (change === 'signed-out' || change === 'signed-in') {
      void client.cancelQueries()
      // Preserve the active identity query's observers while clearing every
      // private result. Removing it while an initial refresh is failing can
      // otherwise leave the mounted route stuck on its old pending query.
      client.removeQueries({ predicate: query => !(query.queryKey.length === 2 && query.queryKey[0] === 'auth' && query.queryKey[1] === 'me') })
      client.setQueryData(meKey, null)
      if (change === 'signed-in') void client.invalidateQueries({ queryKey: meKey }, { cancelRefetch: false })
    } else {
      void client.invalidateQueries({ queryKey: meKey }, { cancelRefetch: false })
    }
  }), [client])
  return null
}

export function UserActivity() {
  const user = useCurrentUser()
  useEffect(() => {
    if (!user.data) return
    let lastSignal = 0
    const activity = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastSignal < 60_000) return
      lastSignal = now
      void apiRequest('/api/v1/auth/activity', { method: 'POST', renewSession: true }).catch(() => {
        // A later protected request surfaces expiration; never extend through polling.
      })
    }
    window.addEventListener('pointerdown', activity, { passive: true })
    window.addEventListener('keydown', activity)
    return () => { window.removeEventListener('pointerdown', activity); window.removeEventListener('keydown', activity) }
  }, [user.data])
  return null
}
