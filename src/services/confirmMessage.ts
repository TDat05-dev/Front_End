import { auth } from '../auth/auth'
import { conversationKey, type Contact } from '../data/contacts'
import type { Message } from '../data/messages'
import { confirmConversationMessage } from '../store/conversationSlice'
import { store } from '../store/store'
import { belongsTo, parseMessage, roomMessages } from '../utils/message'
import { requestMessageHistory } from './chatHistory'

export function confirmSent(contact: Contact, localKey: string, text: string) {
  const me = auth.user
  const key = conversationKey(contact)
  const event = contact.type === 1 ? 'GET_ROOM_CHAT_MES' : 'GET_PEOPLE_CHAT_MES'
  setTimeout(() => {
    if (!me || auth.user !== me) return
    if (!store.getState().conversations.byKey[key]?.messages.some((message) => message.localKey === localKey && message.pending)) return
    requestMessageHistory(event, contact.name)
      .then((response) => {
        if (auth.user !== me || response.status !== 'success') return
        const raw = contact.type === 1 ? roomMessages(response.data) : response.data
        if (!Array.isArray(raw)) return
        const messages = raw.map(parseMessage).filter((message): message is Message =>
          message !== null && message.name === me && message.mes === text && belongsTo(message, contact, me),
        )
        store.dispatch(confirmConversationMessage({ key, localKey, messages }))
      })
      .catch(() => undefined)
  }, 800)
}
