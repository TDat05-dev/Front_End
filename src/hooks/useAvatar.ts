import { useCallback, useSyncExternalStore } from 'react'
import { getAvatar, subscribeAvatar } from '../services/avatarStore'

export function useAvatar(username: string | null | undefined) {
  const name = username ?? ''
  const subscribe = useCallback((listener: () => void) => subscribeAvatar(name, listener), [name])
  const getSnapshot = useCallback(() => getAvatar(name), [name])
  return useSyncExternalStore(subscribe, getSnapshot)
}
