export type Preview = {
  title: string
  description: string
  image: string | null
  site: string
}

const cache = new Map<string, Promise<Preview | null>>()

export function webUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function getLinkPreview(url: string): Promise<Preview | null> {
  const saved = cache.get(url)
  if (saved) return saved

  const result = fetch(
    `https://api.microlink.io/?url=${encodeURIComponent(url)}`,
    { signal: AbortSignal.timeout(15000) },
  )
    .then(async (response) => {
      if (!response.ok) return null
      const result = await response.json()
      if (result.status !== 'success' || !result.data) return null
      const data = result.data
      return {
        title: typeof data.title === 'string' ? data.title : new URL(url).hostname,
        description: typeof data.description === 'string' ? data.description : '',
        image: webUrl(data.image?.url),
        site: typeof data.publisher === 'string' ? data.publisher : new URL(url).hostname,
      }
    })
    .catch(() => null)

  cache.set(url, result)
  return result
}
