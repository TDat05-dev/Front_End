import { useEffect, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { auth } from '../auth/auth'
import { loadContacts } from '../services/contactList'
import { store } from '../store/store'

export default function Protected({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()

  useEffect(() => {
    if (!store.getState().chat.loaded) void loadContacts()
  }, [pathname])

  if (!auth.isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return children
}
