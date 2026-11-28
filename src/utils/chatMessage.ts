import type { UploadedImage } from '../services/imageUpload'

export type ImageMessage = {
  kind: 'image'
  url: string
  name: string
  size: number
}

const ALLOWED_IMAGE_ORIGIN = 'https://firebasestorage.googleapis.com/'

export function buildImageMessage(image: UploadedImage): string {
  const payload: ImageMessage = {
    kind: 'image',
    url: image.url,
    name: image.name,
    size: image.size,
  }
  return JSON.stringify(payload)
}

export function parseImageMessage(mes: string): ImageMessage | null {
  if (!mes.startsWith('{') || !mes.includes('"kind"')) return null
  try {
    const value: unknown = JSON.parse(mes)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.kind !== 'image' || typeof data.url !== 'string') return null
    if (!data.url.startsWith(ALLOWED_IMAGE_ORIGIN)) return null
    return {
      kind: 'image',
      url: data.url,
      name: typeof data.name === 'string' ? data.name : 'Ảnh',
      size: typeof data.size === 'number' ? data.size : 0,
    }
  } catch {
    return null
  }
}
