import type { Contact } from '../data/contacts'
import type { Message } from '../data/messages'
import { readCallSignal } from './callSignal'
import { parseMemberEvent } from './groupMessage'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function parseMessage(value: unknown): Message | null {
  if (!isRecord(value)) return null
  if (typeof value.mes === 'string' && readCallSignal(value.mes)) return null

  const type = Number(value.type)

  if (
      typeof value.name !== 'string' ||
      typeof value.to !== 'string' ||
      typeof value.mes !== 'string' ||
      (type !== 0 && type !== 1)
  ) {
    return null
  }

  return {
    name: value.name,
    to: value.to,
    mes: value.mes,
    type,
    id: typeof value.id === 'number' && value.id > 0 ? value.id : undefined,
    createAt:
        typeof value.createAt === 'string'
            ? value.createAt
            : undefined,
  }
}

export function belongsTo(
    message: Message,
    contact: Contact,
    currentUser: string,
) {
  if (contact.type === 1) {
    return message.type === 1 && message.to === contact.name
  }
  return message.type === 0 && (
      (message.name === currentUser && message.to === contact.name) || (message.name === contact.name && message.to === currentUser)
  )
}

export function latestMessage(messages: Message[]): Message | undefined {
  return messages.reduce<Message | undefined>((latest, message) => {
    if (!latest) return message
    const timeOrder = (message.createAt ?? '').localeCompare(latest.createAt ?? '')
    if (timeOrder > 0 || (timeOrder === 0 && (message.id ?? 0) > (latest.id ?? 0))) {
      return message
    }
    return latest
  }, undefined)
}

export function isKickOf(message: Message, user: string) {
  const event = message.type === 1 ? parseMemberEvent(message.mes) : null
  return event?.kind === 'kick' && event.user.toLowerCase() === user.toLowerCase()
}

export function roomMessages(data: unknown): unknown[] | null {
  if (!isRecord(data)) return null
  const list = data.chatData ?? data.chatMess
  if (list === null || list === undefined) return []
  return Array.isArray(list) ? list : null
}
