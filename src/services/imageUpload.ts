export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024

export type UploadedImage = {
  url: string
  name: string
  size: number
}

export async function uploadImage(file: File): Promise<UploadedImage> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
  const preset = import.meta.env.VITE_CLOUDINARY_IMAGE_PRESET?.trim()

  if (!cloudName || !preset) {
    throw new Error('Chưa cấu hình Cloudinary cho upload ảnh')
  }

  if (!IMAGE_ACCEPT.split(',').includes(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF')
  }
  if (file.size === 0) throw new Error('File ảnh rỗng')
  if (file.size > MAX_IMAGE_SIZE) throw new Error('Ảnh vượt quá 5MB')

  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)

  let response: Response
  try {
    response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        { method: 'POST', body: form },
    )
  } catch {
    throw new Error('Không kết nối được Cloudinary. Hãy thử lại')
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error?.message || 'Upload ảnh thất bại')
  }
  if (typeof data.secure_url !== 'string') {
    throw new Error('Không lấy được đường dẫn ảnh')
  }

  return { url: data.secure_url, name: file.name.slice(0, 100), size: file.size }
}
