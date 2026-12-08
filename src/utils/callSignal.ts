export type CallSignal = {
  app: 'loza'
  kind: 'audio-call'
  id: string
  action: 'offer' | 'answer' | 'end'
  expiresAt: number
  sdp?: string
  part?: number
  total?: number
  encoding?: 'base64'
  sdpLength?: number
  sdpHash?: string
}

function sdpHash(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function decodeCallSdp(signal: CallSignal): string {
  if (!signal.sdp) throw new Error('Thiếu thông tin cuộc gọi')
  if (signal.encoding !== 'base64') {
    throw new Error('Hãy tải lại trang ở cả hai tài khoản để cập nhật tính năng gọi')
  }
  let sdp: string
  try {
    const bytes = Uint8Array.from(atob(signal.sdp), (character) => character.charCodeAt(0))
    sdp = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Dữ liệu cuộc gọi bị lỗi trong quá trình truyền')
  }
  if (sdp.length !== signal.sdpLength || sdpHash(sdp) !== signal.sdpHash) {
    throw new Error('Dữ liệu cuộc gọi không toàn vẹn. Hãy gọi lại')
  }
  if (!/^v=0\r?\n/.test(sdp)) {
    throw new Error('SDP sau giải mã không đúng định dạng. Hãy tải lại trang ở cả hai tài khoản')
  }
  return sdp
}

export function buildCallPackets(signal: CallSignal): string[] {
  if (signal.sdp && !/^v=0\r?\n/.test(signal.sdp)) {
    throw new Error('SDP trước khi gửi không đúng định dạng. Hãy tải lại trang và gọi lại')
  }
  if (signal.sdp && signal.sdp.length > 50000) throw new Error('Thông tin cuộc gọi quá lớn')
  const wire: CallSignal = signal.sdp ? {
    ...signal,
    sdp: btoa(Array.from(new TextEncoder().encode(signal.sdp), (byte) => String.fromCharCode(byte)).join('')),
    encoding: 'base64',
    sdpLength: signal.sdp.length,
    sdpHash: sdpHash(signal.sdp),
  } : signal
  const content = JSON.stringify(wire)
  if (new TextEncoder().encode(content).length <= 1900) return [content]
  if (!wire.sdp) throw new Error('Thiếu thông tin cuộc gọi')
  const chunks = wire.sdp.match(/[\s\S]{1,800}/g) ?? []
  if (chunks.length > 64) throw new Error('Thông tin cuộc gọi quá lớn')
  const packets = chunks.map((sdp, part) => JSON.stringify({ ...wire, sdp, part, total: chunks.length }))
  if (packets.some((packet) => new TextEncoder().encode(packet).length > 1900)) {
    throw new Error('Gói tin cuộc gọi vượt giới hạn cho phép')
  }
  return packets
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
    if (data.encoding !== undefined && (
      data.encoding !== 'base64' ||
      typeof data.sdpLength !== 'number' || !Number.isInteger(data.sdpLength) ||
      data.sdpLength < 1 || data.sdpLength > 50000 ||
      typeof data.sdpHash !== 'string' || !/^[0-9a-f]{8}$/.test(data.sdpHash)
    )) return null
    if (data.part !== undefined || data.total !== undefined) {
      if (
        data.action === 'end' || typeof data.part !== 'number' || typeof data.total !== 'number' ||
        !Number.isInteger(data.part) || !Number.isInteger(data.total) ||
        data.total < 1 || data.total > 64 || data.part < 0 || data.part >= data.total ||
        typeof data.sdp !== 'string' || data.sdp.length > 800
      ) return null
    }
    return {
      app: 'loza',
      kind: 'audio-call',
      id: data.id,
      action: data.action,
      expiresAt: data.expiresAt,
      sdp: typeof data.sdp === 'string' ? data.sdp : undefined,
      part: typeof data.part === 'number' ? data.part : undefined,
      total: typeof data.total === 'number' ? data.total : undefined,
      encoding: data.encoding === 'base64' ? 'base64' : undefined,
      sdpLength: typeof data.sdpLength === 'number' ? data.sdpLength : undefined,
      sdpHash: typeof data.sdpHash === 'string' ? data.sdpHash : undefined,
    }
  } catch {
    return null
  }
}
