import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { conversationKey, type Contact } from '../data/contacts'
import type { Message } from '../data/messages'

interface ChatState {
  contacts: Contact[]
  loaded: boolean
  unreadCounts: Record<string, number>
  lastMessages: Record<string, Message>
}

const initialState: ChatState = {
  contacts: [],
  loaded: false,
  unreadCounts: {},
  lastMessages: {},
}

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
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
    },
    moveToTop(state, action: PayloadAction<Contact>) {
      const key = conversationKey(action.payload)
      state.contacts = [action.payload, ...state.contacts.filter((item) => conversationKey(item) !== key)]
    },
    removeContact(state, action: PayloadAction<string>) {
      const key = action.payload
      state.contacts = state.contacts.filter((item) => conversationKey(item) !== key)
      delete state.unreadCounts[key]
      delete state.lastMessages[key]
    },
    addUnread(state, action: PayloadAction<string>) {
      const key = action.payload
      state.unreadCounts[key] = (state.unreadCounts[key] ?? 0) + 1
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
    resetChat() {
      return initialState
    },
  },
})

export const {
  setContacts,
  moveToTop,
  removeContact,
  addUnread,
  setUnread,
  clearUnread,
  setLastMessage,
  resetChat,
} = chatSlice.actions
export default chatSlice.reducer
