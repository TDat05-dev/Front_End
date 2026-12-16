import { useEffect, useState } from 'react'
import { auth } from '../auth/auth'
import type { Contact } from '../data/contacts'
import { requestHistory } from '../services/chatHistory'
import { parseImageMessage } from '../utils/chatMessage'
import { formatFileSize, parseFileMessage } from '../utils/fileMessage'
import { parseVideoMessage } from '../utils/videoMessage'
import { formatMessageTime } from '../utils/messageTime'
import styles from '../assets/css/ChatInfoPanel.module.scss'

export type ArchiveMessage = {
  name: string
  to: string
  mes: string
  type: number
  createAt?: string
}

type ArchiveItem = {
  kind: 'image' | 'file' | 'video'
  url: string
  name: string
  size: number
  sender: string
  time: string
}

function getItems(messages: unknown[], contact: Contact): ArchiveItem[] {
  const items: ArchiveItem[] = []
  for (const value of messages) {
    if (typeof value !== 'object' || value === null) continue
    const message = value as Record<string, unknown>
    if (typeof message.mes !== 'string' || typeof message.name !== 'string') continue
    const belongs = contact.type === 1
      ? Number(message.type) === 1 && message.to === contact.name
      : Number(message.type) === 0 && (
        (message.name === auth.user && message.to === contact.name) ||
        (message.name === contact.name && message.to === auth.user)
      )
    if (!belongs) continue
    const image = parseImageMessage(message.mes)
    const file = parseFileMessage(message.mes)
    const video = parseVideoMessage(message.mes)
    const media = image ?? file ?? video
    if (!media) continue
    items.push({
      ...media,
      kind: image ? 'image' : file ? 'file' : 'video',
      sender: message.name,
      time: typeof message.createAt === 'string' ? message.createAt : '',
    })
  }
  return items
}

export default function ChatArchive({ contact, messages }: { contact: Contact; messages: ArchiveMessage[] }) {
  const [tab, setTab] = useState<ArchiveItem['kind']>('image')
  const [history, setHistory] = useState<ArchiveItem[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let ignore = false
    setLoading(true)
    setError('')
    const event = contact.type === 1 ? 'GET_ROOM_CHAT_MES' : 'GET_PEOPLE_CHAT_MES'
    requestHistory(event, contact.name, page)
      .then((res) => {
        if (ignore) return
        if (res.status !== 'success') throw new Error(res.mes || 'Không tải được kho lưu trữ')
        let data = res.data
        if (contact.type === 1 && typeof data === 'object' && data !== null) {
          const room = data as Record<string, unknown>
          data = room.chatData ?? room.chatMess ?? []
        }
        if (data == null) data = []
        if (!Array.isArray(data)) throw new Error('Dữ liệu lịch sử không hợp lệ')
        const items = getItems(data, contact)
        setHistory((previous) => [...previous, ...items])
        setHasMore(data.length >= 50)
      })
      .catch((err: unknown) => {
        if (!ignore) setError(err instanceof Error ? err.message : 'Không tải được kho lưu trữ')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => { ignore = true }
  }, [contact.name, contact.type, page, retry])

  const unique = new Map<string, ArchiveItem>()
  for (const item of [...history, ...getItems(messages, contact)]) {
    const key = `${item.kind}:${item.url}`
    const previous = unique.get(key)
    if (!previous || item.time >= previous.time) unique.set(key, item)
  }
  const items = [...unique.values()]
    .filter((item) => item.kind === tab)
    .sort((a, b) => b.time.localeCompare(a.time))

  return (
    <section className={styles.section} aria-label="Kho lưu trữ hội thoại">
      <h3 className={styles.archiveTitle}>Kho lưu trữ</h3>
      <div className={styles.archiveTabs}>
        {(['image', 'file', 'video'] as const).map((kind) => (
          <button type="button" key={kind} aria-pressed={tab === kind} onClick={() => setTab(kind)}>
            {kind === 'image' ? 'Ảnh' : kind === 'file' ? 'File' : 'Video'}
          </button>
        ))}
      </div>
      {!loading && !error && items.length === 0 && <p className={styles.empty}>Chưa có nội dung trong phần lịch sử đã tải</p>}
      <div className={tab === 'image' ? styles.imageGrid : styles.files}>
        {items.map((item) => (
          <div key={item.url}>
            {item.kind === 'image' ? (
              <a href={item.url} target="_blank" rel="noreferrer" className={styles.archiveImage} title={`${item.sender} · ${formatMessageTime(item.time)}`}>
                <img src={item.url} alt={item.name} loading="lazy" />
              </a>
            ) : item.kind === 'video' ? (
              <div className={styles.archiveVideo}>
                <video src={item.url} controls preload="metadata" />
                <a href={item.url} target="_blank" rel="noreferrer">{item.name}</a>
                <small>{item.sender} · {formatMessageTime(item.time)}</small>
              </div>
            ) : (
              <a href={item.url} target="_blank" rel="noreferrer" className={styles.file} title={`${item.sender} · ${formatMessageTime(item.time)}`}>
                <i className="fa-regular fa-file" aria-hidden="true" />
                <span className={styles.fileName}>{item.name}</span>
                <span className={styles.muted}>{formatFileSize(item.size)}</span>
                <i className="fa-solid fa-circle-arrow-down" aria-hidden="true" />
              </a>
            )}
          </div>
        ))}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {(hasMore || error) && (
        <button type="button" className={styles.archiveMore} disabled={loading} onClick={() => {
          setLoading(true)
          if (error) setRetry((value) => value + 1)
          else setPage((value) => value + 1)
        }}>
          {loading ? 'Đang tải...' : error ? 'Thử lại' : 'Tải thêm lịch sử'}
        </button>
      )}
    </section>
  )
}
