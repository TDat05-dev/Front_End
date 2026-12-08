export type CallSignal = {
  app: 'loza'
  kind: 'audio-call'
  id: string
  action: 'offer' | 'answer' | 'end'
  expiresAt: number
  sdp?: string
}

export function readCallSignal(content: string): CallSignal | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (
      data.app !== 'loza' || data.kind !== 'audio-call' ||
      typeof data.id !== 'string' || !data.id ||
      typeof data.expiresAt !== 'number' || !Number.isFinite(data.expiresAt) ||
      (data.action !== 'offer' && data.action !== 'answer' && data.action !== 'end')
    ) return null
    if (data.action !== 'end' && (typeof data.sdp !== 'string' || !data.sdp)) return null
    return {
      app: 'loza',
      kind: 'audio-call',
      id: data.id,
      action: data.action,
      expiresAt: data.expiresAt,
      sdp: typeof data.sdp === 'string' ? data.sdp : undefined,
    }
  } catch {
    return null
  }
}
