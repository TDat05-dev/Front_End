import { request } from './socket'
import type { SocketResponse } from './socket'
import { readCallSignal } from '../utils/callSignal'

let historyQueue: Promise<void> = Promise.resolve()

export function requestHistory(event: string, name: string, page = 1) {
  const result = historyQueue.then(() => request<unknown>(event, { name, page }))
  historyQueue = result.then(() => undefined, () => undefined)
  return result
}

export async function requestMessageHistory(event: string, name: string): Promise<SocketResponse> {
  const messages: unknown[] = []
  const pages = new Set<string>()
  let first: SocketResponse | undefined
  let room: Record<string, unknown> | undefined

  for (let page = 1; ; page++) {
    const response = await requestHistory(event, name, page)
    if (response.status !== 'success') return response
    first ??= response
    let raw = response.data
    if (event === 'GET_ROOM_CHAT_MES' && raw != null) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new Error('Dữ liệu phòng chat không đúng định dạng')
      }
      const data = raw as Record<string, unknown>
      room ??= data
      raw = data.chatData ?? data.chatMess ?? []
    }
    if (raw == null) raw = []
    if (!Array.isArray(raw)) throw new Error('Lịch sử tin nhắn không đúng định dạng')
    const signature = JSON.stringify(raw)
    if (raw.length > 0 && pages.has(signature)) {
      throw new Error('Máy chủ trả lại cùng một trang lịch sử, chưa thể tải tin nhắn cũ hơn')
    }
    pages.add(signature)
    for (const item of raw) {
      if (typeof item !== 'object' || item === null) continue
      const value = item as Record<string, unknown>
      if (typeof value.mes === 'string' && !readCallSignal(value.mes)) messages.push(item)
    }
    if (messages.length >= 50 || raw.length < 50) {
      return {
        ...first,
        data: room ? { ...room, chatData: messages } : messages,
      }
    }
  }
}
