import { useEffect, useState, type FormEvent } from 'react'
import styles from '../assets/css/InviteMemberPopup.module.scss'
import { hasMember } from '../services/rooms'
import { request, send } from '../services/socket'
import { buildInviteMessage } from '../utils/groupMessage'

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/
const AVATAR_COLORS = ['#0068ff', '#12b76a', '#f79009', '#ee46bc', '#7a5af8', '#06aed4']

interface InviteMemberPopupProps {
  room: string
  members: string[]
  suggestions: string[]
  onClose: () => void
}

function initials(name: string) {
  const words = name.split(/[_-]+/).filter(Boolean)
  if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

export default function InviteMemberPopup({ room, members, suggestions, onClose }: InviteMemberPopupProps) {
  const [name, setName] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invited, setInvited] = useState<string[]>([])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const query = name.trim().toLowerCase()
  const people = [...new Set(suggestions)]
    .filter((user) => !hasMember(members, user))
    .filter((user) => user.toLowerCase().includes(query))
    .sort((a, b) => a.localeCompare(b))

  const sendInvite = (user: string) => {
    send('SEND_CHAT', { type: 'people', to: user, mes: buildInviteMessage(room) })
    setInvited((prev) => (prev.includes(user) ? prev : [...prev, user]))
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const user = name.trim()
    if (!user || checking) return
    setError(null)
    if (!USERNAME_PATTERN.test(user)) {
      setError('Tên đăng nhập chỉ gồm chữ, số và dấu gạch dưới')
      return
    }
    if (hasMember(members, user)) {
      setError(`${user} đã ở trong nhóm`)
      return
    }
    setChecking(true)
    request<{ status?: unknown }>('CHECK_USER_EXIST', { user })
      .then((res) => {
        if (res.status !== 'success' || res.data?.status !== true) throw new Error(`Không có tài khoản ${user}`)
        sendInvite(user)
        setName('')
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setChecking(false))
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.popup} role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <h2 id="invite-title">Mời vào nhóm</h2>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </header>

        <p className={styles.room}>
          <i className="fa-solid fa-users" aria-hidden="true" />
          {room}
        </p>

        <form className={styles.form} onSubmit={handleSubmit}>
          <input
            className={styles.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nhập tên đăng nhập"
            aria-label="Tên đăng nhập người được mời"
            autoFocus
          />
          <button type="submit" className={styles.submit} disabled={!name.trim() || checking}>
            {checking ? 'Đang kiểm tra...' : 'Mời'}
          </button>
        </form>
        {error && <p className={styles.error}>{error}</p>}

        <div className={styles.list}>
          <h3 className={styles.sectionTitle}>Người bạn đã nhắn tin</h3>
          {people.length === 0 && <p className={styles.note}>{query ? 'Không có ai trùng tên' : 'Không có gợi ý'}</p>}
          <ul>
            {people.map((user) => {
              const sent = invited.includes(user)
              return (
                <li key={user} className={styles.item}>
                  <span className={styles.avatar} style={{ background: AVATAR_COLORS[user.length % AVATAR_COLORS.length] }}>
                    {initials(user)}
                  </span>
                  <span className={styles.name}>{user}</span>
                  <button type="button" className={`${styles.inviteButton} ${sent ? styles.sent : ''}`} disabled={sent} onClick={() => sendInvite(user)}>
                    {sent ? 'Đã mời' : 'Mời'}
                  </button>
                </li>
              )
            })}
          </ul>
          {invited.length > 0 && (
            <p className={styles.success}>
              <i className="fa-solid fa-circle-check" aria-hidden="true" />
              Đã gửi lời mời tới {invited.join(', ')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
