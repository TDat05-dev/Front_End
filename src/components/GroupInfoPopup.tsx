import { useEffect, useState } from 'react'
import styles from '../assets/css/GroupInfoPopup.module.scss'
import { auth } from '../auth/auth'
import { getRoomInfo, leaveRoom } from '../services/rooms'

const AVATAR_COLORS = ['#0068ff', '#12b76a', '#f79009', '#ee46bc', '#7a5af8', '#06aed4']

interface GroupInfoPopupProps {
  name: string
  onClose: () => void
  onLeft: () => void
}

function initials(name: string) {
  const words = name.split(/[_-]+/).filter(Boolean)
  if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

export default function GroupInfoPopup({ name, onClose, onLeft }: GroupInfoPopupProps) {
  const me = auth.user ?? ''
  const [members, setMembers] = useState<string[] | null>(null)
  const [owner, setOwner] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    let ignore = false
    getRoomInfo(name)
      .then((info) => {
        if (ignore) return
        if (!info) {
          setError('Không tải được thông tin nhóm')
          return
        }
        setMembers(info.members)
        setOwner(info.owner)
      })
      .catch((err: Error) => {
        if (!ignore) setError(err.message)
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [name])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const isOwner = owner.toLowerCase() === me.toLowerCase()

  const handleLeave = () => {
    if (!confirming) {
      setConfirming(true)
      return
    }
    setLeaving(true)
    setError(null)
    leaveRoom(name)
      .then(() => onLeft())
      .catch((err: Error) => {
        setError(isOwner ? 'Trưởng nhóm không thể rời nhóm' : err.message)
        setConfirming(false)
        setLeaving(false)
      })
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.popup} role="dialog" aria-modal="true" aria-labelledby="group-info-title" onClick={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <h2 id="group-info-title">Thông tin nhóm</h2>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </header>

        <div className={styles.summary}>
          <span className={styles.groupAvatar}>
            <i className="fa-solid fa-users" aria-hidden="true" />
          </span>
          <h3 className={styles.groupName}>{name}</h3>
          {members && <span className={styles.count}>{members.length} thành viên</span>}
        </div>

        <div className={styles.body}>
          <h4 className={styles.sectionTitle}>Thành viên</h4>
          {loading && <p className={styles.note}>Đang tải thành viên...</p>}
          {members && (
            <ul className={styles.list}>
              {members.map((member) => (
                <li key={member} className={styles.item}>
                  <span className={styles.avatar} style={{ background: AVATAR_COLORS[member.length % AVATAR_COLORS.length] }}>
                    {initials(member)}
                  </span>
                  <span className={styles.name}>
                    {member}
                    {member.toLowerCase() === me.toLowerCase() && <span className={styles.me}> (Bạn)</span>}
                  </span>
                  {member.toLowerCase() === owner.toLowerCase() && <span className={styles.ownerBadge}>Trưởng nhóm</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className={styles.footer}>
          {error && <p className={styles.error}>{error}</p>}
          {isOwner ? (
            <p className={styles.note}>Bạn là trưởng nhóm nên không thể rời nhóm.</p>
          ) : (
            <button type="button" className={styles.leaveButton} onClick={handleLeave} disabled={leaving || loading}>
              <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
              {leaving ? 'Đang rời nhóm...' : confirming ? 'Bấm lần nữa để xác nhận rời nhóm' : 'Rời nhóm'}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
