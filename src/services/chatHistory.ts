import { request } from './socket'

let historyQueue: Promise<void> = Promise.resolve()

export function requestHistory(event: string, name: string, page = 1) {
  const result = historyQueue.then(() => request<unknown>(event, { name, page }))
  historyQueue = result.then(() => undefined, () => undefined)
  return result
}
