import type { UploadedVideo } from '../services/videoUpload'

export function buildVideoMessage(video: UploadedVideo) {
  return JSON.stringify({ kind: 'video', ...video })
}

export function parseVideoMessage(content: string): UploadedVideo | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.kind !== 'video' || typeof data.url !== 'string') return null

    // Chỉ phát video nằm trên Cloudinary của nhóm
    const url = new URL(data.url)
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim()
    if (
      !cloudName || url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(`/${cloudName}/video/upload/`)
    ) return null

    return {
      url: data.url,
      name: typeof data.name === 'string' ? data.name : 'Video',
      size: typeof data.size === 'number' ? data.size : 0,
    }
  } catch {
    return null
  }
}
