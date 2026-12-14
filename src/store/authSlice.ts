import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

export interface AuthState {
  isAuthenticated: boolean
  user: string | null
  reLoginCode: string | null
}

const AUTH_KEY = 'loza_auth'
const EMPTY_AUTH: AuthState = { isAuthenticated: false, user: null, reLoginCode: null }

function loadAuth(): AuthState {
  try {
    const raw = sessionStorage.getItem(AUTH_KEY)
    if (!raw) return EMPTY_AUTH
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return EMPTY_AUTH
    const saved = data as Record<string, unknown>
    if (
      saved.isAuthenticated !== true ||
      typeof saved.user !== 'string' || saved.user === '' ||
      typeof saved.reLoginCode !== 'string' || saved.reLoginCode === ''
    ) {
      return EMPTY_AUTH
    }
    return { isAuthenticated: true, user: saved.user, reLoginCode: saved.reLoginCode }
  } catch {
    return EMPTY_AUTH
  }
}

export function persistAuth(state: AuthState) {
  try {
    if (state.isAuthenticated) sessionStorage.setItem(AUTH_KEY, JSON.stringify(state))
    else sessionStorage.removeItem(AUTH_KEY)
  } catch {
    return
  }
}

const authSlice = createSlice({
  name: 'auth',
  initialState: loadAuth,
  reducers: {
    loggedIn(_state, action: PayloadAction<{ user: string; reLoginCode: string }>) {
      return { isAuthenticated: true, user: action.payload.user, reLoginCode: action.payload.reLoginCode }
    },
    loggedOut() {
      return EMPTY_AUTH
    },
  },
})

export const { loggedIn, loggedOut } = authSlice.actions

export const selectIsAuthenticated = (state: { auth: AuthState }) => state.auth.isAuthenticated
export const selectCurrentUser = (state: { auth: AuthState }) => state.auth.user

export default authSlice.reducer
