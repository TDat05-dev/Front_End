import { useEffect, useState } from 'react'
import { checkUserOnline } from '../services/onlineStatus'
import { getStatus, onStatusChange } from '../services/socket'

const POLL_INTERVAL = 45_000
const MAX_USERS_PER_ROUND = 30

export type OnlineMap = Record<string, boolean>

export function useOnlineStatus(users: string[], priorityUser?: string | null): OnlineMap {
  const [online, setOnline] = useState<OnlineMap>({})
  const others = [...new Set(users.filter((user) => user && user !== priorityUser))].sort()
  const usersKey = [...(priorityUser ? [priorityUser] : []), ...others]
      .slice(0, MAX_USERS_PER_ROUND)
      .join('\n')

  useEffect(() => {
    const targets = usersKey ? usersKey.split('\n') : []
    if (targets.length === 0) return

    let cancelled = false
    let running = false

    async function poll() {
      if (running || document.visibilityState !== 'visible' || getStatus().state !== 'online') return
      running = true
      try {
        for (const user of targets) {
          if (cancelled) return
          const status = await checkUserOnline(user)
          if (cancelled) return
          if (status === null) continue
          setOnline((previous) => (previous[user] === status ? previous : { ...previous, [user]: status }))
        }
      } finally {
        running = false
      }
    }

    function handleVisible() {
      if (document.visibilityState === 'visible') void poll()
    }

    // Mở trang lúc socket còn đang kết nối thì lượt đầu bị bỏ qua -> hỏi ngay khi vừa online lại.
    let wasOnline = getStatus().state === 'online'
    const offStatus = onStatusChange(() => {
      const isOnline = getStatus().state === 'online'
      if (isOnline && !wasOnline) void poll()
      wasOnline = isOnline
    })

    void poll()
    const timer = setInterval(() => void poll(), POLL_INTERVAL)
    document.addEventListener('visibilitychange', handleVisible)
    return () => {
      cancelled = true
      clearInterval(timer)
      offStatus()
      document.removeEventListener('visibilitychange', handleVisible)
    }
  }, [usersKey])

  return online
}
