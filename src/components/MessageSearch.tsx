import { useEffect, useState } from 'react'
import { auth } from '../auth/auth'
import type { Contact } from '../data/contacts'
import { requestHistory } from '../services/chatHistory'
import { formatMessageTime } from '../utils/messageTime'
import { normalizeSearch, parseSearchMessage, searchableText, searchMessageKey, type SearchMessage } from '../utils/messageSearch'
import styles from '../assets/css/MessageSearch.module.scss'
import DisplayName from './DisplayName'

type Props = {
  contact: Contact
  messages: unknown[]
  onClose: () => void
  onSelect: (message: SearchMessage) => void
}

export default function MessageSearch({ contact, messages, onClose, onSelect }: Props) {
  const [keyword, setKeyword] = useState('')
  const [history, setHistory] = useState<SearchMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const me = auth.user ?? ''

  useEffect(() => {
    let ignore = false
    setLoading(true)
    setError('')
    setHistory([])
    const event = contact.type === 1 ? 'GET_ROOM_CHAT_MES' : 'GET_PEOPLE_CHAT_MES'
    const collected: SearchMessage[] = []
    const pages = new Set<string>()
    async function load() {
      for (let page = 1; ; page++) {
        if (ignore || auth.user !== me) return
        const response = await requestHistory(event, contact.name, page)
        if (ignore || auth.user !== me) return
        if (response.status !== 'success') throw new Error(response.mes || 'Không tải được lịch sử tìm kiếm')
        let raw = response.data
        if (contact.type === 1 && raw != null) {
          if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Dữ liệu hội thoại không hợp lệ')
          const room = raw as Record<string, unknown>
          raw = room.chatData ?? room.chatMess ?? []
        }
        if (raw == null) raw = []
        if (!Array.isArray(raw)) throw new Error('Lịch sử tin nhắn không hợp lệ')
        const signature = JSON.stringify(raw)
        if (raw.length > 0 && pages.has(signature)) throw new Error('Máy chủ lặp lại trang lịch sử. Kết quả hiện tại chưa đầy đủ')
        pages.add(signature)
        for (const value of raw) {
          const message = parseSearchMessage(value, contact, me)
          if (message) collected.push(message)
        }
        setHistory([...collected])
        if (raw.length < 50) return
      }
    }
    void load().catch((err: unknown) => {
      if (!ignore) setError(err instanceof Error ? err.message : 'Không tìm được tin nhắn')
    }).finally(() => {
      if (!ignore) setLoading(false)
    })
    return () => { ignore = true }
  }, [contact.name, contact.type, me, retry])

  const unique = new Map<string, SearchMessage>()
  for (const value of [...history, ...messages]) {
    const message = parseSearchMessage(value, contact, me)
    if (message) unique.set(searchMessageKey(message), message)
  }
  const query = normalizeSearch(keyword)
  const results = query ? [...unique.values()]
    .filter((message) => normalizeSearch(searchableText(message.mes)).includes(query))
    .sort((a, b) => (b.createAt ?? '').localeCompare(a.createAt ?? '') || (b.id ?? 0) - (a.id ?? 0)) : []

  return (
    <aside className={styles.panel} aria-label="Tìm tin nhắn trong hội thoại">
      <header className={styles.header}>
        <h2>Tìm tin nhắn</h2>
        <button type="button" onClick={onClose} aria-label="Quay lại thông tin hội thoại">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
        </button>
      </header>
      <div className={styles.search}>
        <input autoFocus type="search" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="Nhập nội dung cần tìm..." aria-label="Nội dung tin nhắn cần tìm" />
        {query && <p aria-live="polite">{results.length} kết quả{loading || error ? ' trong phần đã tải' : ''}</p>}
        {error && <div role="alert"><p>{error}</p><button type="button" disabled={loading} onClick={() => setRetry((value) => value + 1)}>Thử lại</button></div>}
      </div>
      <div className={styles.results}>
        {!query && <p className={styles.empty}>Nhập từ khóa để tìm trong đoạn chat với {contact.type === 0 ? <DisplayName username={contact.name} /> : contact.name}</p>}
        {query && !loading && !error && results.length === 0 && <p className={styles.empty}>Không tìm thấy tin nhắn phù hợp</p>}
        {results.map((message) => (
          <button type="button" key={searchMessageKey(message)} className={styles.result} onClick={() => onSelect(message)}>
            <strong>{message.name === me ? 'Bạn' : <DisplayName username={message.name} />}</strong>
            <span>{searchableText(message.mes)}</span>
            <small>{formatMessageTime(message.createAt)}</small>
          </button>
        ))}
      </div>
    </aside>
  )
}
