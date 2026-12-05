import { request } from './socket'
let queue: Promise<unknown> = Promise.resolve()

const GAP_BETWEEN_CHECKS = 250

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function checkUserOnline(user: string): Promise<boolean | null> {
  const result = queue.then(async () => {
    try {
      const res = await request<{ status?: unknown }>('CHECK_USER_ONLINE', { user })
      if (res.status !== 'success' || res.event !== 'CHECK_USER_ONLINE') return null
      return res.data?.status === true
    } catch {
      return null
    } finally {
      await wait(GAP_BETWEEN_CHECKS)
    }
  })
  queue = result
  return result
}
