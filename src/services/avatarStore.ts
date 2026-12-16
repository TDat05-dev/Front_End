import { onValue, ref } from 'firebase/database'
import { getFirebaseDatabase, isFirebaseConfigured } from './firebase'
import { DISPLAY_NAME_MAX_LENGTH, isValidAvatarUrl } from '../utils/profile'

type PublicProfile = {
  avatar: string
  displayName: string
}

type Entry = {
  profile: PublicProfile
  listeners: Set<() => void>
  stop: () => void
}

const USERNAME_PATTERN = /^[A-Za-z0-9_]{1,50}$/
const EMPTY_PROFILE: PublicProfile = { avatar: '', displayName: '' }
const entries = new Map<string, Entry>()

function toPublicProfile(value: unknown): PublicProfile {
  if (!value || typeof value !== 'object') return EMPTY_PROFILE
  const data = value as Record<string, unknown>
  const displayName = typeof data.displayName === 'string'
    ? data.displayName.trim().replace(/\s+/g, ' ').slice(0, DISPLAY_NAME_MAX_LENGTH)
    : ''
  return {
    avatar: isValidAvatarUrl(data.avatar) ? data.avatar : '',
    displayName,
  }
}

export function getAvatar(username: string) {
  return entries.get(username)?.profile.avatar ?? ''
}

export function getDisplayName(username: string) {
  return entries.get(username)?.profile.displayName ?? ''
}

export function subscribeProfile(username: string, listener: () => void) {
  if (!isFirebaseConfigured || !USERNAME_PATTERN.test(username)) return () => {}

  let entry = entries.get(username)
  if (!entry) {
    const created: Entry = { profile: EMPTY_PROFILE, listeners: new Set(), stop: () => {} }
    const update = (profile: PublicProfile) => {
      if (profile.avatar === created.profile.avatar && profile.displayName === created.profile.displayName) return
      created.profile = profile
      created.listeners.forEach((notify) => notify())
    }
    try {
      created.stop = onValue(
        ref(getFirebaseDatabase(), `profiles/${username}`),
        (snapshot) => update(toPublicProfile(snapshot.val())),
        () => update(EMPTY_PROFILE),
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
