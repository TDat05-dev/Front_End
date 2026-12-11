import { auth } from '../auth/auth'
import { buildCallMessage, type CallMessage } from '../utils/callMessage'
import { send } from './socket'

type OutgoingCallMessage = {
  name: string
  to: string
  mes: string
  type: 0
  createAt: string
}

const listeners = new Set<(message: OutgoingCallMessage) => void>()

export async function saveCallHistory(peer: string, call: CallMessage) {
  if (!auth.isAuthenticated || !auth.user) return
  const user = auth.user
  await new Promise<void>((resolve) => setTimeout(resolve, 1000))
  if (!auth.isAuthenticated || auth.user !== user) return
  const mes = buildCallMessage(call)
  send('SEND_CHAT', { type: 'people', to: peer, mes })
  const message: OutgoingCallMessage = {
    name: user, to: peer, mes, type: 0,
    createAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
  }
  listeners.forEach((listener) => listener(message))
}

export function onCallHistory(listener: (message: OutgoingCallMessage) => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
