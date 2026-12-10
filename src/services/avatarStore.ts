import { onValue, ref } from 'firebase/database'
import { getFirebaseDatabase, isFirebaseConfigured } from './firebase'
import { isValidAvatarUrl } from '../utils/profile'

type Entry = {
  avatar: string
  listeners: Set<() => void>
  stop: () => void
}

const USERNAME_PATTERN = /^[A-Za-z0-9_]{1,50}$/
const entries = new Map<string, Entry>()

export function getAvatar(username: string) {
  return entries.get(username)?.avatar ?? ''
}

export function subscribeAvatar(username: string, listener: () => void) {
  if (!isFirebaseConfigured || !USERNAME_PATTERN.test(username)) return () => {}

  let entry = entries.get(username)
  if (!entry) {
    const created: Entry = { avatar: '', listeners: new Set(), stop: () => {} }
    try {
      created.stop = onValue(
        ref(getFirebaseDatabase(), `profiles/${username}/avatar`),
        (snapshot) => {
          const value: unknown = snapshot.val()
          const avatar = isValidAvatarUrl(value) ? value : ''
          if (avatar === created.avatar) return
          created.avatar = avatar
          created.listeners.forEach((notify) => notify())
        },
        () => {
          created.avatar = ''
          created.listeners.forEach((notify) => notify())
        },
      )
    } catch {
      return () => {}
    }
    entries.set(username, created)
    entry = created
  }

  const current = entry
  current.listeners.add(listener)
  return () => {
    current.listeners.delete(listener)
    if (current.listeners.size === 0) {
      current.stop()
      entries.delete(username)
    }
  }
}
