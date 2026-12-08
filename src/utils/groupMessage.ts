export type InviteMessage = {
  kind: 'invite'
  room: string
}

export function buildInviteMessage(room: string) {
  return JSON.stringify({ app: 'loza', kind: 'invite', room })
}

export function parseInviteMessage(content: string): InviteMessage | null {
  if (!content.startsWith('{') || !content.includes('"invite"')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.app !== 'loza' || data.kind !== 'invite' || typeof data.room !== 'string' || !data.room.trim()) return null
    return { kind: 'invite', room: data.room }
  } catch {
    return null
  }
}
