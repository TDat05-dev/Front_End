import { useEffect, useState } from 'react'
import { getRoomInfo, type RoomInfo } from '../services/rooms'
import { useAppSelector } from '../store/hooks'

export function useRoomInfo(name: string | null) {
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [roomError, setRoomError] = useState<string | null>(null)
  const memberChanges = useAppSelector((state) => (name ? state.chat.memberChanges[name] ?? 0 : 0))
  const [firstChanges] = useState(memberChanges)

  useEffect(() => {
    if (!name) return
    let ignore = false
    getRoomInfo(name)
      .then((info) => {
        if (ignore) return
        if (info) setRoom(info)
        else setRoomError('Không tải được thành viên')
      })
      .catch((err: Error) => {
        if (!ignore) setRoomError(err.message)
      })
    return () => {
      ignore = true
    }
  }, [name])

  useEffect(() => {
    if (!name || memberChanges === firstChanges) return
    let ignore = false
    const timer = setTimeout(() => {
      getRoomInfo(name)
        .then((info) => {
          if (!ignore && info) setRoom(info)
        })
        .catch(() => undefined)
    }, 1000)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [name, memberChanges, firstChanges])

  return { room, setRoom, roomError, setRoomError }
}
