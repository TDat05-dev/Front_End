import { resetChat } from '../store/chatSlice'
import { store } from '../store/store'
import { loggedIn, loggedOut, persistAuth } from '../store/authSlice'

export const auth = {
  get isAuthenticated() {
    return store.getState().auth.isAuthenticated
  },
  get user() {
    return store.getState().auth.user
  },
  get reLoginCode() {
    return store.getState().auth.reLoginCode
  },
}

export function saveAuth(user: string, reLoginCode: string) {
  if (!user || !reLoginCode) return
  store.dispatch(loggedIn({ user, reLoginCode }))
  persistAuth(store.getState().auth)
}

export function clearAuth() {
  store.dispatch(resetChat())
  store.dispatch(loggedOut())
  persistAuth(store.getState().auth)
}
