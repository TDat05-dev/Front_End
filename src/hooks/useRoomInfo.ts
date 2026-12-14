import { useEffect, useRef } from 'react'
import { auth } from '../auth/auth'
import { getRoomInfo, type RoomInfo } from '../services/rooms'
import { useAppDispatch, useAppSelector } from '../store/hooks'
import { emptyRoom, finishRoomLoading, setRoomError as updateRoomError, setRoomInfo, startRoomLoading } from '../store/roomSlice'
import { store } from '../store/store'

const requests = new Map<string, { requestId: string; task: Promise<void> }>()

function loadRoom(name: string, version: number) {
  const me = auth.user
  const key = JSON.stringify([me, name, version])
  const pending = requests.get(key)
  if (pending && store.getState().rooms[name]?.requestId === pending.requestId) return pending.task
  const requestId = crypto.randomUUID()
  store.dispatch(startRoomLoading({ name, requestId }))
  const task = getRoomInfo(name)
    .then((info) => {
      if (auth.user !== me || (store.getState().chat.memberChanges[name] ?? 0) !== version) return
      store.dispatch(finishRoomLoading({ name, requestId, info, error: info ? null : 'Không tải được thành viên' }))
    })
    .catch((error: unknown) => {
      if (auth.user !== me || (store.getState().chat.memberChanges[name] ?? 0) !== version) return
      store.dispatch(finishRoomLoading({ name, requestId, info: null, error: error instanceof Error ? error.message : 'Không tải được thành viên' }))
    })
    .finally(() => {
      if (requests.get(key)?.requestId === requestId) requests.delete(key)
    })
  requests.set(key, { requestId, task })
  return task
}

export function useRoomInfo(name: string | null) {
  const dispatch = useAppDispatch()
  const data = useAppSelector((state) => name ? state.rooms[name] ?? emptyRoom : emptyRoom)
  const memberChanges = useAppSelector((state) => (name ? state.chat.memberChanges[name] ?? 0 : 0))
  const previous = useRef<{ name: string | null; version: number } | null>(null)

  useEffect(() => {
    if (!name) return
    const changed = previous.current?.name === name && previous.current.version !== memberChanges
    previous.current = { name, version: memberChanges }
    if (!changed) {
      void loadRoom(name, memberChanges)
      return
    }
    const timer = setTimeout(() => { void loadRoom(name, memberChanges) }, 1000)
    return () => clearTimeout(timer)
  }, [name, memberChanges])

  function setRoom(value: RoomInfo | null | ((room: RoomInfo | null) => RoomInfo | null)) {
    if (!name) return
    const current = store.getState().rooms[name]?.info ?? null
    dispatch(setRoomInfo({ name, info: typeof value === 'function' ? value(current) : value }))
  }

  function setRoomError(error: string | null) {
    if (name) dispatch(updateRoomError({ name, error }))
  }

  return { room: data.info, setRoom, roomError: data.error, setRoomError, loading: data.loading }
}
