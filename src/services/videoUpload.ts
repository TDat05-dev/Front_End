export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime'
export const MAX_VIDEO_SIZE = 50 * 1024 * 1024

export type UploadedVideo = {
  url: string
  name: string
  size: number
}

type CloudinaryResponse = {
  secure_url?: unknown
  error?: { message?: unknown }
}

export function uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<UploadedVideo> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
  const preset = import.meta.env.VITE_CLOUDINARY_VIDEO_PRESET?.trim()

  if (!cloudName || !preset) {
    return Promise.reject(new Error('Chưa cấu hình Cloudinary cho upload video'))
  }
  if (!VIDEO_ACCEPT.split(',').includes(file.type)) {
    return Promise.reject(new Error('Chỉ hỗ trợ video MP4, WEBM hoặc MOV'))
  }
  if (file.size === 0) return Promise.reject(new Error('File video rỗng'))
  if (file.size > MAX_VIDEO_SIZE) return Promise.reject(new Error('Video vượt quá 50MB'))

  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onerror = () => reject(new Error('Không kết nối được Cloudinary. Kiểm tra mạng rồi thử lại'))
    xhr.onload = () => {
      let data: CloudinaryResponse = {}
      try {
        data = JSON.parse(xhr.responseText) as CloudinaryResponse
      } catch {
        data = {}
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const message = typeof data.error?.message === 'string' ? data.error.message : ''
        reject(new Error(message ? `Cloudinary: ${message}` : `Upload video thất bại (HTTP ${xhr.status})`))
        return
      }
      if (typeof data.secure_url !== 'string') {
        reject(new Error('Không lấy được đường dẫn video'))
        return
      }
      resolve({ url: data.secure_url, name: file.name.slice(0, 100), size: file.size })
    }

    xhr.send(form)
  })
}
