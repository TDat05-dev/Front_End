import { get, ref, serverTimestamp, set } from 'firebase/database'
import { getFirebaseDatabase, isFirebaseConfigured } from './firebase'
import { getProfile, parseProfile, saveProfile, type Profile } from '../utils/profile'

const REQUEST_TIMEOUT = 8000
const USERNAME_PATTERN = /^[A-Za-z0-9_]{1,50}$/

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), REQUEST_TIMEOUT)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function profileRef(username: string) {
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error('Tên người dùng không hợp lệ')
  }
  return ref(getFirebaseDatabase(), `profiles/${username}`)
}

function toFriendlyError(error: unknown, fallback: string) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  if (code.includes('permission-denied') || (error instanceof Error && /permission/i.test(error.message))) {
    return new Error('Firebase từ chối dữ liệu (kiểm tra Rules hoặc nội dung nhập)')
  }
  return error instanceof Error ? error : new Error(fallback)
}

export async function fetchProfile(username: string): Promise<Profile> {
  if (!isFirebaseConfigured) return getProfile(username)
  try {
    const snapshot = await withTimeout(get(profileRef(username)), 'Không tải được hồ sơ từ Firebase')
    if (!snapshot.exists()) return getProfile(username)
    const profile = parseProfile(username, snapshot.val())
    saveProfile(username, profile)
    return profile
  } catch (error: unknown) {
    throw toFriendlyError(error, 'Không tải được hồ sơ từ Firebase')
  }
}

export async function storeProfile(username: string, profile: Profile): Promise<void> {
  if (isFirebaseConfigured) {
    try {
      await withTimeout(
        set(profileRef(username), { ...profile, updatedAt: serverTimestamp() }),
        'Lưu lên Firebase quá lâu, hãy thử lại',
      )
    } catch (error: unknown) {
      throw toFriendlyError(error, 'Không lưu được hồ sơ lên Firebase')
    }
  }
  if (!saveProfile(username, profile) && !isFirebaseConfigured) {
    throw new Error('Trình duyệt không cho phép lưu dữ liệu, vui lòng thử lại')
  }
}
