export type MessagePart = | { type: 'text'; text: string } | { type: 'sticker'; id: string }

export function hasContent(parts: MessagePart[]) {
  return parts.some((part) => part.type === 'sticker' || part.text.trim().length > 0)
}

export function buildRichMessage(parts: MessagePart[]) {
  if (parts.every((part) => part.type === 'text')) {
    return parts.map((part) => part.type === 'text' ? part.text : '').join('').trim()
  }
  return JSON.stringify({ app: 'loza', version: 1, kind: 'rich', parts })
}

export function parseRichMessage(content: string): MessagePart[] | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.app !== 'loza' || data.version !== 1 || data.kind !== 'rich' || !Array.isArray(data.parts)) return null
    const parts: MessagePart[] = []
    for (const item of data.parts) {
      if (typeof item !== 'object' || item === null) return null
      const part = item as Record<string, unknown>
      if (part.type === 'text' && typeof part.text === 'string') {
        parts.push({ type: 'text', text: part.text })
      } else if (part.type === 'sticker' && typeof part.id === 'string') {
        parts.push({ type: 'sticker', id: part.id })
      } else {
        return null
      }
    }
    return parts
  } catch {
    return null
  }
}
