import type { Contact } from '../data/contacts'
import { findSticker } from '../data/stickers'
import { readCallSignal } from './callSignal'
import { callMessageText, parseCallMessage } from './callMessage'
import { parseImageMessage } from './chatMessage'
import { parseFileMessage } from './fileMessage'
import { parseVideoMessage } from './videoMessage'
import { parseRichMessage } from './richMessage'
import { parseInviteMessage } from './groupMessage'

export type SearchMessage = {
  id?: number
  name: string
  to: string
  mes: string
  type: 0 | 1
  createAt?: string
}

export function searchMessageKey(message: SearchMessage) {
  return message.id !== undefined
    ? `${message.type}:${message.id}`
    : JSON.stringify([message.type, message.name, message.to, message.mes, message.createAt])
}

export function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim()
}

export function searchableText(content: string) {
  const call = parseCallMessage(content)
  if (call) return callMessageText(call)
  const file = parseFileMessage(content)
  if (file) return `[File] ${file.name}`
  const image = parseImageMessage(content)
  if (image) return `[Ảnh] ${image.name}`
  const video = parseVideoMessage(content)
  if (video) return `[Video] ${video.name}`
  const invite = parseInviteMessage(content)
  if (invite) return `[Lời mời] ${invite.room}`
  const parts = parseRichMessage(content)
  return parts ? parts.map((part) => part.type === 'text'
    ? part.text : `[Sticker] ${findSticker(part.id)?.name ?? ''}`).join('') : content
}

export function parseSearchMessage(value: unknown, contact: Contact, me: string): SearchMessage | null {
  if (typeof value !== 'object' || value === null) return null
  const data = value as Record<string, unknown>
  const type = Number(data.type)
  if (typeof data.name !== 'string' || typeof data.to !== 'string' ||
    typeof data.mes !== 'string' || (type !== 0 && type !== 1) || readCallSignal(data.mes)) return null
  const belongs = contact.type === 1
    ? type === 1 && data.to === contact.name
    : type === 0 && ((data.name === me && data.to === contact.name) || (data.name === contact.name && data.to === me))
  if (!belongs) return null
  return {
    id: typeof data.id === 'number' && data.id > 0 ? data.id : undefined,
    name: data.name, to: data.to, mes: data.mes, type,
    createAt: typeof data.createAt === 'string' ? data.createAt : undefined,
  }
}
