import { auth } from '../auth/auth'
import { getAddedContacts } from '../data/addedContacts'
import { conversationKey, type Contact, type ContactType } from '../data/contacts'
import type { Message } from '../data/messages'
import { countUnread, finishFirstLoad } from '../data/readMarks'
import { setContacts, setLastMessage, setListError, setUnread, startLoading } from '../store/chatSlice'
import { store } from '../store/store'
import { belongsTo, isRecord, latestMessage, parseMessage, roomMessages } from '../utils/message'
import { requestMessageHistory } from './chatHistory'
import { hasMember, leaveIfKicked, roomInfo } from './rooms'
import { request } from './socket'

let lastRun = 0

export function messageVersion(contact: Contact) {
  return store.getState().chat.versions[conversationKey(contact)] ?? 0
}

export function updatePreview(contact: Contact, history: Message[], version: number) {
  if (messageVersion(contact) !== version) return
  store.dispatch(setLastMessage({ key: conversationKey(contact), message: latestMessage(history) }))
}

function updateUnread(contact: Contact, history: Message[], version: number, me: string) {
  const key = conversationKey(contact)
  if (messageVersion(contact) !== version || store.getState().chat.readingKey === key) return
  store.dispatch(setUnread({ key, count: countUnread(me, key, history) }))
}

function readContacts(data: unknown[], type: ContactType, me: string) {
  const contacts: Contact[] = []
  for (const item of data) {
    if (!isRecord(item) || Number(item.type) !== type || typeof item.name !== 'string' || !item.name.trim()) continue
    const name = item.name
    if ((type === 0 && name === me) || contacts.some((contact) => contact.name === name)) continue
    contacts.push({ name, type, actionTime: type === 1 && typeof item.actionTime === 'string' ? item.actionTime : '' })
  }
  return contacts
}

async function loadPerson(contact: Contact, me: string, isStale: () => boolean) {
  const version = messageVersion(contact)
  const response = await requestMessageHistory('GET_PEOPLE_CHAT_MES', contact.name)
  if (isStale()) return null
  if (response.status !== 'success') throw new Error(response.mes || `Không kiểm tra được lịch sử với ${contact.name}`)
  if (!Array.isArray(response.data)) throw new Error(`Lịch sử với ${contact.name} không đúng định dạng`)
  const history = response.data
    .map(parseMessage)
    .filter((message): message is Message => message !== null && belongsTo(message, contact, me))
  updatePreview(contact, history, version)
  if (history.length === 0) return null
  updateUnread(contact, history, version, me)
  return { ...contact, actionTime: latestMessage(history)?.createAt ?? '' }
}

async function loadRoom(room: Contact, me: string, isStale: () => boolean) {
  const version = messageVersion(room)
  const response = await requestMessageHistory('GET_ROOM_CHAT_MES', room.name).catch(() => null)
  if (isStale() || response?.status !== 'success') return null
  const info = roomInfo(response.data)
  if (info && (leaveIfKicked(room.name, info, me) || !hasMember(info.members, me))) return null
  const list = roomMessages(response.data)
  if (!list) return room
  const history = list
    .map(parseMessage)
    .filter((message): message is Message => message !== null && belongsTo(message, room, me))
  updatePreview(room, history, version)
  updateUnread(room, history, version, me)
  return { ...room, actionTime: latestMessage(history)?.createAt ?? room.actionTime }
}

export async function loadContacts(force = false) {
  const me = auth.user
  if (!me || (store.getState().chat.loadingList && !force)) return
  const run = ++lastRun
  const isStale = () => run !== lastRun || auth.user !== me
  const before = store.getState().chat.contacts.map(conversationKey)
  store.dispatch(startLoading())

  try {
    const response = await request<unknown>('GET_USER_LIST')
    if (isStale()) return
    if (response.status !== 'success') throw new Error(response.mes || 'Không tải được danh sách hội thoại')
    if (!Array.isArray(response.data)) throw new Error('Danh sách hội thoại không đúng định dạng')

    const found: Contact[] = []
    for (const person of readContacts(response.data, 0, me)) {
      const contact = await loadPerson(person, me, isStale)
      if (isStale()) return
      if (contact) found.push(contact)
    }
    for (const item of readContacts(response.data, 1, me)) {
      const room = await loadRoom(item, me, isStale)
      if (isStale()) return
      if (room) found.push(room)
    }
    found.sort((a, b) => b.actionTime.localeCompare(a.actionTime))

    const added = getAddedContacts(me).filter((contact) => !found.some((item) => item.type === 0 && item.name === contact.name))
    const loadedKeys = [...added, ...found].map(conversationKey)
    const { contacts, readingKey } = store.getState().chat
    const selectedKey = store.getState().conversations.selectedKey
    const recent = contacts.filter((contact) => {
      const key = conversationKey(contact)
      return !loadedKeys.includes(key) && (!before.includes(key) || key === readingKey || key === selectedKey)
    })
    store.dispatch(setContacts([...recent, ...added, ...found]))
    finishFirstLoad(me)
  } catch (error) {
    if (isStale()) return
    const reason = error instanceof Error ? error.message : 'Đã xảy ra lỗi'
    store.dispatch(setListError(`Chưa tải được danh sách hội thoại: ${reason}`))
  }
}
