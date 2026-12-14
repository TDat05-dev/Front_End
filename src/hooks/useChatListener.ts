import { useEffect } from 'react'
import { auth } from '../auth/auth'
import { conversationKey, type Contact } from '../data/contacts'
import { addLiveRead } from '../data/readMarks'
import { onCallHistory } from '../services/callHistory'
import { confirmSent } from '../services/confirmMessage'
import { loadContacts } from '../services/contactList'
import { getRoomInfo, isKicked, leaveRoom } from '../services/rooms'
import { connect, getStatus, on, onStatusChange } from '../services/socket'
import { receiveMessage, removeContact, setKickedRoom, setListError } from '../store/chatSlice'
import { store } from '../store/store'
import { addConversationMessage, displayMessage } from '../store/conversationSlice'
import { isKickOf, parseMessage } from '../utils/message'

const receivedIds = new Set<string>()

async function handleKicked(room: string, me: string) {
  await new Promise((resolve) => setTimeout(resolve, 800))
  const info = await getRoomInfo(room).catch(() => null)
  if (!info || !isKicked(info, me)) return
  await leaveRoom(room).catch(() => undefined)
  if (auth.user !== me) return
  store.dispatch(removeContact(conversationKey({ name: room, type: 1 })))
  store.dispatch(setKickedRoom(room))
}

function isDuplicate(id: string) {
  if (receivedIds.has(id)) return true
  receivedIds.add(id)
  if (receivedIds.size > 2000) {
    const oldest = receivedIds.values().next().value
    if (oldest !== undefined) receivedIds.delete(oldest)
  }
  return false
}

export function useChatListener() {
  useEffect(() => {
    if (auth.isAuthenticated) connect()

    const offMessage = on('SEND_CHAT', (response) => {
      const message = response.status === 'success' ? parseMessage(response.data) : null
      const me = auth.user
      if (!message || !me) return
      if (message.type === 0 && (message.name === me) === (message.to === me)) return
      if (isKickOf(message, me)) {
        void handleKicked(message.to, me)
        return
      }
      const createAt = message.createAt ?? new Date().toISOString().slice(0, 19).replace('T', ' ')
      const contact: Contact = {
        name: message.type === 1 || message.name === me ? message.to : message.name,
        type: message.type,
        actionTime: createAt,
      }
      const key = conversationKey(contact)
      if (message.id !== undefined && isDuplicate(`${me}:${key}:${message.id}`)) return

      const isReading = store.getState().chat.readingKey === key &&
        document.visibilityState === 'visible' && document.hasFocus()
      const fromOther = message.name !== me
      if (fromOther && isReading) addLiveRead(me, key, 1)
      store.dispatch(receiveMessage({ contact, message: { ...message, createAt }, unread: fromOther && !isReading }))
      store.dispatch(addConversationMessage({ key, message: displayMessage({ ...message, createAt }) }))
    })

    const offCallHistory = onCallHistory((message) => {
      if (auth.user !== message.name) return
      const contact: Contact = { name: message.to, type: 0, actionTime: message.createAt }
      store.dispatch(receiveMessage({ contact, message, unread: false }))
      const pending = displayMessage(message, true)
      store.dispatch(addConversationMessage({ key: conversationKey(contact), message: pending }))
      confirmSent(contact, pending.localKey, message.mes)
    })

    let lostConnection = false
    const offStatus = onStatusChange(() => {
      const { state } = getStatus()
      if (state === 'reconnecting' || state === 'offline') lostConnection = true
    })
    const offRelogin = on('RE_LOGIN', (response) => {
      if (response.status !== 'success') {
        store.dispatch(setListError('Phiên đã hết hạn. Vui lòng đăng nhập lại.'))
        return
      }
      if (lostConnection) void loadContacts(true)
      lostConnection = false
    })

    return () => {
      offStatus()
      offRelogin()
      offMessage()
      offCallHistory()
    }
  }, [])
}
