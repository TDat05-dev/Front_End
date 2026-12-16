import { useCallback, useSyncExternalStore } from 'react'
import { getDisplayName, subscribeProfile } from '../services/avatarStore'

export function useDisplayName(username: string | null | undefined) {
  const name = username ?? ''
  const subscribe = useCallback((listener: () => void) => subscribeProfile(name, listener), [name])
  const getSnapshot = useCallback(() => getDisplayName(name), [name])
  const displayName = useSyncExternalStore(subscribe, getSnapshot)
  return displayName || name
}
