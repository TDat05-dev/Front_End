import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { RoomInfo } from '../services/rooms'
import { removeContact, resetChat } from './chatSlice'

interface RoomState {
  info: RoomInfo | null
  loading: boolean
  error: string | null
  requestId?: string
}

export const emptyRoom: RoomState = { info: null, loading: false, error: null }

const initialState: Record<string, RoomState> = {}

const roomSlice = createSlice({
  name: 'rooms',
  initialState,
  reducers: {
    startRoomLoading(state, action: PayloadAction<{ name: string; requestId: string }>) {
      const { name, requestId } = action.payload
      const room = state[name] ??= { info: null, loading: false, error: null }
      room.loading = true
      room.error = null
      room.requestId = requestId
    },
    finishRoomLoading(state, action: PayloadAction<{ name: string; requestId: string; info: RoomInfo | null; error: string | null }>) {
      const { name, requestId, info, error } = action.payload
      const room = state[name]
      if (!room || room.requestId !== requestId) return
      if (info) room.info = info
      room.error = error
      room.loading = false
    },
    setRoomInfo(state, action: PayloadAction<{ name: string; info: RoomInfo | null }>) {
      const { name, info } = action.payload
      const room = state[name] ??= { info: null, loading: false, error: null }
      room.info = info
    },
    setRoomError(state, action: PayloadAction<{ name: string; error: string | null }>) {
      const { name, error } = action.payload
      const room = state[name] ??= { info: null, loading: false, error: null }
      room.error = error
    },
  },
  extraReducers: (builder) => {
    builder.addCase(removeContact, (state, action) => {
      if (action.payload.startsWith('1:')) delete state[action.payload.slice(2)]
    })
    builder.addCase(resetChat, () => initialState)
  },
})

export const { startRoomLoading, finishRoomLoading, setRoomInfo, setRoomError } = roomSlice.actions

export default roomSlice.reducer
