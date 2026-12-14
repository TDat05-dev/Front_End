import { useEffect, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { loadContacts } from '../services/contactList'
import { store } from '../store/store'
import { useAppSelector } from '../store/hooks'
import { selectIsAuthenticated } from '../store/authSlice'

export default function Protected({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const isAuthenticated = useAppSelector(selectIsAuthenticated)

  useEffect(() => {
    if (isAuthenticated && !store.getState().chat.loaded) void loadContacts()
  }, [pathname, isAuthenticated])

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return children
}
