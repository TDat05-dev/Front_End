import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { conversationKey, type Contact } from '../data/contacts'
import type { Message } from '../data/messages'
import { parseMemberEvent } from '../utils/groupMessage'

interface ChatState {
  contacts: Contact[]
  loaded: boolean
  loadingList: boolean
  listError: string | null
  unreadCounts: Record<string, number>
  lastMessages: Record<string, Message>
  versions: Record<string, number>
  memberChanges: Record<string, number>
  readingKey: string | null
  kickedRoom: string | null
}

const initialState: ChatState = {
  contacts: [],
  loaded: false,
  loadingList: false,
  listError: null,
  unreadCounts: {},
  lastMessages: {},
  versions: {},
  memberChanges: {},
  readingKey: null,
  kickedRoom: null,
}

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    startLoading(state) {
      state.loadingList = true
      state.listError = null
    },
    setListError(state, action: PayloadAction<string>) {
      state.loadingList = false
      state.listError = action.payload
    },
    setContacts(state, action: PayloadAction<Contact[]>) {
      const keys = action.payload.map(conversationKey)
      for (const key of Object.keys(state.unreadCounts)) {
        if (!keys.includes(key)) delete state.unreadCounts[key]
      }
      for (const key of Object.keys(state.lastMessages)) {
        if (!keys.includes(key)) delete state.lastMessages[key]
      }
      state.contacts = action.payload
      state.loaded = true
      state.loadingList = false
      state.listError = null
    },
    moveToTop(state, action: PayloadAction<Contact>) {
      const key = conversationKey(action.payload)
      state.contacts = [action.payload, ...state.contacts.filter((item) => conversationKey(item) !== key)]
      if (action.payload.type === 1 && state.kickedRoom === action.payload.name) state.kickedRoom = null
    },
    receiveMessage(state, action: PayloadAction<{ contact: Contact; message: Message; unread: boolean }>) {
      const { contact, message, unread } = action.payload
      const key = conversationKey(contact)
      state.contacts = [contact, ...state.contacts.filter((item) => conversationKey(item) !== key)]
      state.lastMessages[key] = message
      state.versions[key] = (state.versions[key] ?? 0) + 1
      if (unread) state.unreadCounts[key] = (state.unreadCounts[key] ?? 0) + 1
      if (contact.type === 1 && parseMemberEvent(message.mes)) {
        state.memberChanges[contact.name] = (state.memberChanges[contact.name] ?? 0) + 1
      }
    },
    removeContact(state, action: PayloadAction<string>) {
      const key = action.payload
      state.contacts = state.contacts.filter((item) => conversationKey(item) !== key)
      delete state.unreadCounts[key]
      delete state.lastMessages[key]
    },
    setUnread(state, action: PayloadAction<{ key: string; count: number }>) {
      const { key, count } = action.payload
      if (count > 0) state.unreadCounts[key] = count
      else delete state.unreadCounts[key]
    },
    clearUnread(state, action: PayloadAction<string>) {
      delete state.unreadCounts[action.payload]
    },
    setLastMessage(state, action: PayloadAction<{ key: string; message?: Message }>) {
      const { key, message } = action.payload
      if (message) state.lastMessages[key] = message
      else delete state.lastMessages[key]
    },
    setReadingKey(state, action: PayloadAction<string | null>) {
      state.readingKey = action.payload
    },
    setKickedRoom(state, action: PayloadAction<string | null>) {
      state.kickedRoom = action.payload
    },
    resetChat() {
      return initialState
    },
  },
})

export const {
  startLoading,
  setListError,
  setContacts,
  moveToTop,
  receiveMessage,
  removeContact,
  setUnread,
  clearUnread,
  setLastMessage,
  setReadingKey,
  setKickedRoom,
  resetChat,
} = chatSlice.actions

export function totalUnread(state: { chat: ChatState }) {
  return Object.values(state.chat.unreadCounts).reduce((sum, count) => sum + count, 0)
}

export default chatSlice.reducer
