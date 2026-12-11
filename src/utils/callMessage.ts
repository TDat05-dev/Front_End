export type CallMessage = {
  callId: string
  status: 'ended' | 'unanswered'
  duration: number
}

export function buildCallMessage(call: CallMessage) {
  return JSON.stringify({ app: 'loza', kind: 'call-history', ...call })
}

export function parseCallMessage(content: string): CallMessage | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (
      data.app !== 'loza' || data.kind !== 'call-history' ||
      typeof data.callId !== 'string' || !data.callId ||
      (data.status !== 'ended' && data.status !== 'unanswered') ||
      typeof data.duration !== 'number' || !Number.isSafeInteger(data.duration) || data.duration < 0
    ) return null
    return { callId: data.callId, status: data.status, duration: data.duration }
  } catch {
    return null
  }
}

export function formatCallDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function callMessageText(call: CallMessage) {
  return call.status === 'ended'
    ? `Cuộc gọi thoại · ${formatCallDuration(call.duration)}`
    : 'Cuộc gọi chưa kết nối'
}
