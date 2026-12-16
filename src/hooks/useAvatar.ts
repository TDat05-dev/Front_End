import { useCallback, useSyncExternalStore } from 'react'
import { getAvatar, subscribeProfile } from '../services/avatarStore'

export function useAvatar(username: string | null | undefined) {
  const name = username ?? ''
  const subscribe = useCallback((listener: () => void) => subscribeProfile(name, listener), [name])
  const getSnapshot = useCallback(() => getAvatar(name), [name])
  return useSyncExternalStore(subscribe, getSnapshot)
}
