import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { conversationKey, type Contact } from '../data/contacts'
import type { Message } from '../data/messages'
import { removeContact, resetChat } from './chatSlice'

export type DisplayMessage = Message & {
  localKey: string
  pending?: boolean
}

interface Conversation {
  messages: DisplayMessage[]
  loading: boolean
  error: string | null
  requestId?: string
}

interface ConversationState {
  selectedKey: string | null
  byKey: Record<string, Conversation>
}

export const emptyConversation: Conversation = { messages: [], loading: false, error: null }

const initialState: ConversationState = { selectedKey: null, byKey: {} }

export function displayMessage(message: Message, pending = false): DisplayMessage {
  return { ...message, localKey: crypto.randomUUID(), pending }
}

function sameMessage(a: Message, b: Message) {
  return a.name === b.name && a.to === b.to && a.type === b.type && a.mes === b.mes
}

function addMessage(messages: DisplayMessage[], message: DisplayMessage) {
  const saved = message.id === undefined ? -1 : messages.findIndex((item) => item.id === message.id)
  if (saved >= 0) return
  const existing = message.pending ? -1 : messages.findIndex((item) =>
    sameMessage(item, message) && (item.pending || (message.id !== undefined && item.id === undefined)),
  )
  if (existing >= 0) messages[existing] = { ...message, localKey: messages[existing].localKey }
  else messages.push(message)
}

const conversationSlice = createSlice({
  name: 'conversations',
  initialState,
  reducers: {
    selectConversation(state, action: PayloadAction<Contact | null>) {
      const contact = action.payload
      state.selectedKey = contact ? conversationKey(contact) : null
    },
    setConversationLoading(state, action: PayloadAction<{ key: string; loading: boolean; requestId: string }>) {
      const { key, loading, requestId } = action.payload
      if (!loading && state.byKey[key]?.requestId !== requestId) return
      const conversation = state.byKey[key] ??= { messages: [], loading: false, error: null }
      conversation.loading = loading
      conversation.requestId = requestId
    },
    setConversationError(state, action: PayloadAction<{ key: string; error: string | null }>) {
      const { key, error } = action.payload
      const conversation = state.byKey[key] ??= { messages: [], loading: false, error: null }
      conversation.error = error
    },
    addConversationMessage(state, action: PayloadAction<{ key: string; message: DisplayMessage }>) {
      const { key, message } = action.payload
      const conversation = state.byKey[key] ??= { messages: [], loading: false, error: null }
      addMessage(conversation.messages, message)
    },
    mergeConversationHistory(state, action: PayloadAction<{ key: string; messages: DisplayMessage[] }>) {
      const { key, messages } = action.payload
      const conversation = state.byKey[key] ??= { messages: [], loading: false, error: null }
      for (const message of messages) {
        const duplicate = message.id === undefined && conversation.messages.some((item) =>
          item.id === undefined && !item.pending && sameMessage(item, message) && item.createAt === message.createAt,
        )
        if (!duplicate) addMessage(conversation.messages, message)
      }
      conversation.messages.sort((a, b) =>
        (a.createAt ?? '').localeCompare(b.createAt ?? '') || (a.id ?? 0) - (b.id ?? 0),
      )
    },
    confirmConversationMessage(state, action: PayloadAction<{ key: string; localKey: string; messages: Message[] }>) {
      const { key, localKey, messages } = action.payload
      const conversation = state.byKey[key]
      const pending = conversation?.messages.findIndex((item) => item.localKey === localKey && item.pending) ?? -1
      if (!conversation || pending < 0) return
      const saved = messages.find((message) => message.id !== undefined && !conversation.messages.some((item) => item.id === message.id))
      if (saved) conversation.messages[pending] = { ...saved, localKey }
    },
  },
  extraReducers: (builder) => {
    builder.addCase(removeContact, (state, action) => {
      delete state.byKey[action.payload]
      if (state.selectedKey === action.payload) state.selectedKey = null
    })
    builder.addCase(resetChat, () => initialState)
  },
})

export const {
  selectConversation,
  setConversationLoading,
  setConversationError,
  addConversationMessage,
  mergeConversationHistory,
  confirmConversationMessage,
} = conversationSlice.actions

export default conversationSlice.reducer
