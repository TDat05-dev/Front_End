import type { Message } from './messages'

type ReadMark = {
  id: number
  liveRead: number
}

type ReadData = {
  ready: boolean
  marks: Record<string, ReadMark>
}

function storageKey(owner: string) {
  return `loza_read_${owner}`
}

function load(owner: string): ReadData {
  try {
    const saved = localStorage.getItem(storageKey(owner))
    return saved ? JSON.parse(saved) : { ready: false, marks: {} }
  } catch {
    return { ready: false, marks: {} }
  }
}

function save(owner: string, data: ReadData) {
  try {
    localStorage.setItem(storageKey(owner), JSON.stringify(data))
  } catch {
    return
  }
}

function lastId(messages: Message[]) {
  return Math.max(0, ...messages.map((message) => message.id ?? 0))
}

export function markRead(owner: string, key: string, messages: Message[]) {
  const data = load(owner)
  data.marks[key] = { id: lastId(messages), liveRead: 0 }
  save(owner, data)
}

export function addLiveRead(owner: string, key: string, count: number) {
  const data = load(owner)
  const mark = data.marks[key] ?? { id: 0, liveRead: 0 }
  data.marks[key] = { ...mark, liveRead: mark.liveRead + count }
  save(owner, data)
}

export function countUnread(owner: string, key: string, messages: Message[]) {
  const data = load(owner)
  const mark = data.marks[key]
  if (!mark && (!data.ready || key.startsWith('1:'))) {
    markRead(owner, key, messages)
    return 0
  }
  const newer = messages.filter((message) => message.name !== owner && (message.id ?? 0) > (mark?.id ?? 0))
  return Math.max(0, newer.length - (mark?.liveRead ?? 0))
}

export function finishFirstLoad(owner: string) {
  const data = load(owner)
  if (!data.ready) save(owner, { ...data, ready: true })
}
