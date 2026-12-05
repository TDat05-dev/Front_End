export const FILE_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.7z'
export const MAX_FILE_SIZE = 10 * 1024 * 1024

export type UploadedFile = {
  url: string
  name: string
  size: number
}

export async function uploadFile(file: File): Promise<UploadedFile> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
  const preset = import.meta.env.VITE_CLOUDINARY_FILE_PRESET?.trim()

  if (!cloudName || !preset) {
    throw new Error('Chưa cấu hình Cloudinary cho upload file')
  }

  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!extension || !FILE_ACCEPT.split(',').includes(`.${extension}`)) {
    throw new Error('Chỉ hỗ trợ PDF, Word, Excel, PowerPoint, TXT, CSV và file nén')
  }
  if (file.size === 0) throw new Error('File rỗng')
  if (file.size > MAX_FILE_SIZE) throw new Error('File vượt quá 10MB')

  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)

  let response: Response
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`,
      { method: 'POST', body: form },
    )
  } catch {
    throw new Error('Không kết nối được Cloudinary. Hãy thử lại')
  }

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.error?.message || 'Upload file thất bại')
  }
  if (typeof data.secure_url !== 'string') {
    throw new Error('Không lấy được đường dẫn file')
  }

  return { url: data.secure_url, name: file.name, size: file.size }
}
