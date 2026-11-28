import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage'
import { getFirebaseStorage } from './firebase'

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export const IMAGE_ACCEPT = Object.keys(ALLOWED_TYPES).join(',')

export type UploadedImage = {
  url: string
  name: string
  size: number
}

export function validateImage(file: File): string | null {
  if (!ALLOWED_TYPES[file.type]) {
    return 'Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF'
  }
  if (file.size === 0) {
    return 'File ảnh rỗng'
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return 'Ảnh vượt quá 5MB'
  }
  return null
}

function safeSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50) || 'unknown'
}

export function uploadImage(
    file: File,
    username: string,
    onProgress?: (percent: number) => void,
): Promise<UploadedImage> {
  const error = validateImage(file)
  if (error) return Promise.reject(new Error(error))

  const extension = ALLOWED_TYPES[file.type]
  const path = `chat-images/${safeSegment(username)}/${Date.now()}-${crypto.randomUUID()}.${extension}`
  const storageRef = ref(getFirebaseStorage(), path)
  const task = uploadBytesResumable(storageRef, file, {
    contentType: file.type,
    cacheControl: 'public, max-age=31536000',
  })

  return new Promise((resolve, reject) => {
    task.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0) {
            onProgress?.(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
          }
        },
        (uploadError) => {
          reject(new Error(toFriendlyMessage(uploadError.code)))
        },
        () => {
          getDownloadURL(task.snapshot.ref)
              .then((url) => resolve({ url, name: file.name.slice(0, 100), size: file.size }))
              .catch(() => reject(new Error('Upload xong nhưng không lấy được link ảnh')))
        },
    )
  })
}

function toFriendlyMessage(code: string) {
  switch (code) {
    case 'storage/unauthorized':
      return 'Firebase từ chối upload (kiểm tra lại Storage Rules, định dạng hoặc dung lượng ảnh)'
    case 'storage/canceled':
      return 'Đã hủy upload'
    case 'storage/quota-exceeded':
      return 'Firebase Storage đã hết dung lượng'
    case 'storage/retry-limit-exceeded':
      return 'Mạng không ổn định, upload thất bại. Hãy thử lại'
    default:
      return 'Upload ảnh thất bại. Hãy thử lại'
  }
}
