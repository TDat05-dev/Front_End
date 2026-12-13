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

export type MemberEvent = {
  kind: 'kick' | 'join' | 'leave'
  user: string
}

export function buildKickMessage(user: string) {
  return JSON.stringify({ app: 'loza', kind: 'kick', user })
}

export function buildJoinMessage(user: string) {
  return JSON.stringify({ app: 'loza', kind: 'join', user })
}

export function buildLeaveMessage(user: string) {
  return JSON.stringify({ app: 'loza', kind: 'leave', user })
}

export function parseMemberEvent(content: string): MemberEvent | null {
  if (!content.startsWith('{') || !content.includes('"loza"')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.app !== 'loza' || (data.kind !== 'kick' && data.kind !== 'join' && data.kind !== 'leave') || typeof data.user !== 'string') return null
    return { kind: data.kind, user: data.user }
  } catch {
    return null
  }
}

export function memberEventText(event: MemberEvent, sender: string) {
  if (event.kind === 'kick') return `${sender} đã mời ${event.user} ra khỏi nhóm`
  return event.kind === 'leave' ? `${event.user} đã rời nhóm` : `${event.user} đã tham gia nhóm`
}
