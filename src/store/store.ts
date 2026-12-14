import { configureStore } from '@reduxjs/toolkit'
import chatReducer from './chatSlice'
import conversationReducer from './conversationSlice'
import roomReducer from './roomSlice'
import authReducer from './authSlice'

export const store = configureStore({
  reducer: {
    chat: chatReducer,
    conversations: conversationReducer,
    rooms: roomReducer,
    auth: authReducer,
  },
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
