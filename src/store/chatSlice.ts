import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Contact } from '../data/contacts'

interface ChatState {
  contacts: Contact[]
  unreadCounts: Record<string, number>
}

const initialState: ChatState = {
  contacts: [],
  unreadCounts: {},
}

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    setContacts(state, action: PayloadAction<Contact[]>) {
      state.contacts = action.payload
    },
    addUnread(state, action: PayloadAction<string>) {
      const key = action.payload
      state.unreadCounts[key] = (state.unreadCounts[key] ?? 0) + 1
    },
    clearUnread(state, action: PayloadAction<string>) {
      delete state.unreadCounts[action.payload]
    },
    resetChat() {
      return initialState
    },
  },
})

export const { setContacts, addUnread, clearUnread, resetChat } = chatSlice.actions
export default chatSlice.reducer
