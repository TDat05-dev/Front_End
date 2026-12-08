import type { UploadedImage } from '../services/imageUpload'

export function buildImageMessage(image: UploadedImage) {
  return JSON.stringify({ kind: 'image', ...image })
}

export function parseImageMessage(content: string): UploadedImage | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.kind !== 'image' || typeof data.url !== 'string') return null

    const url = new URL(data.url)
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
    if (
        !cloudName || url.protocol !== 'https:' ||
        url.hostname !== 'res.cloudinary.com' ||
        !url.pathname.startsWith(`/${cloudName}/image/upload/`)
    ) return null

    return {
      url: data.url,
      name: typeof data.name === 'string' ? data.name : 'Ảnh',
      size: typeof data.size === 'number' ? data.size : 0,
    }
  } catch {
    return null
  }
}
