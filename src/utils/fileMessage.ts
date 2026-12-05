import type { UploadedFile } from '../services/fileUpload'

export function buildFileMessage(file: UploadedFile) {
  return JSON.stringify({ kind: 'file', ...file })
}

export function parseFileMessage(content: string): UploadedFile | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (
      data.kind !== 'file' ||
      typeof data.url !== 'string' ||
      typeof data.name !== 'string' ||
      typeof data.size !== 'number' ||
      !Number.isFinite(data.size) || data.size <= 0
    ) return null

    const url = new URL(data.url)
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
    if (
      !cloudName || url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(`/${cloudName}/raw/upload/`)
    ) return null

    return { url: data.url, name: data.name, size: data.size }
  } catch {
    return null
  }
}

export function formatFileSize(size: number) {
  return size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`
}
