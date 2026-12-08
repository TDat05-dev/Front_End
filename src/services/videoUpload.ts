export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime'
// Cloudinary free cho phép tối đa 100MB/video; nhóm giới hạn 50MB để upload nhanh và đỡ tốn credit
export const MAX_VIDEO_SIZE = 50 * 1024 * 1024

export type UploadedVideo = {
  url: string
  name: string
  size: number
}

export async function uploadVideo(file: File): Promise<UploadedVideo> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
  const preset = import.meta.env.VITE_CLOUDINARY_VIDEO_PRESET?.trim()

  if (!cloudName || !preset) {
    throw new Error('Chưa cấu hình Cloudinary cho upload video')
  }

  if (!VIDEO_ACCEPT.split(',').includes(file.type)) {
    throw new Error('Chỉ hỗ trợ video MP4, WEBM hoặc MOV')
  }
  if (file.size === 0) throw new Error('File video rỗng')
  if (file.size > MAX_VIDEO_SIZE) throw new Error('Video vượt quá 50MB')

  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)

  let response: Response
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`,
      { method: 'POST', body: form },
    )
  } catch {
    throw new Error('Không kết nối được Cloudinary. Hãy thử lại')
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error?.message || 'Upload video thất bại')
  }
  if (typeof data.secure_url !== 'string') {
    throw new Error('Không lấy được đường dẫn video')
  }

  return { url: data.secure_url, name: file.name.slice(0, 100), size: file.size }
}
