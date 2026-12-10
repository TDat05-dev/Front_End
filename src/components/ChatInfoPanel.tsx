import { useEffect, useState, type ReactNode } from 'react'
import styles from '../assets/css/ChatInfoPanel.module.scss'
import { auth } from '../auth/auth'
import type { Contact } from '../data/contacts'
import { getRoomInfo, leaveRoom } from '../services/rooms'
import InviteMemberPopup from './InviteMemberPopup'
import UserAvatar from './UserAvatar'
import ChatArchive, { type ArchiveMessage } from './ChatArchive'
import MessageSearch from './MessageSearch'
import type { SearchMessage } from '../utils/messageSearch'

const AVATAR_COLORS = ['#0068ff', '#12b76a', '#f79009', '#ee46bc', '#7a5af8', '#06aed4']

interface ChatInfoPanelProps {
  contact: Contact
  online?: boolean
  messages: ArchiveMessage[]
  suggestions?: string[]
  onKick?: (user: string) => boolean
  onClose: () => void
  onLeft: () => void
  onSearchSelect: (message: SearchMessage) => void
}

type SectionKey = 'members'

function initials(name: string) {
  const words = name.split(/[_-]+/).filter(Boolean)
  if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

function Section({ title, icon, open, onToggle, children }: {
  title: string
  icon: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className={styles.section}>
      <button type="button" className={styles.sectionHeader} aria-expanded={open} onClick={onToggle}>
        <i className={icon} aria-hidden="true" />
        <span>{title}</span>
        <i className={`fa-solid fa-chevron-down ${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true" />
      </button>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </section>
  )
}

export default function ChatInfoPanel({ contact, online, messages, suggestions = [], onKick, onClose, onLeft, onSearchSelect }: ChatInfoPanelProps) {
  const me = auth.user ?? ''
  const isGroup = contact.type === 1
  const [open, setOpen] = useState<Record<SectionKey, boolean>>({ members: true })
  const [room, setRoom] = useState<{ owner: string; members: string[] } | null>(null)
  const [roomError, setRoomError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [confirmKick, setConfirmKick] = useState<string | null>(null)

  const handleKick = (user: string) => {
    if (confirmKick !== user) {
      setConfirmKick(user)
      return
    }
    setConfirmKick(null)
    if (!onKick || !onKick(user)) {
      setRoomError(`Không xóa được ${user} khỏi nhóm`)
      return
    }
    setRoom((prev) => (prev ? { ...prev, members: prev.members.filter((member) => member !== user) } : prev))
  }

  useEffect(() => {
    if (!isGroup) return
    let ignore = false
    getRoomInfo(contact.name)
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
  }, [contact.name, isGroup])

  const toggle = (key: SectionKey) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }))
  const isOwner = room !== null && room.owner.toLowerCase() === me.toLowerCase()

  const handleLeave = () => {
    if (!confirming) {
      setConfirming(true)
      return
    }
    setLeaving(true)
    setRoomError(null)
    leaveRoom(contact.name)
      .then(() => onLeft())
      .catch((err: Error) => {
        setRoomError(err.message)
        setConfirming(false)
        setLeaving(false)
      })
  }

  const status = isGroup
    ? room ? `${room.members.length} thành viên` : 'Nhóm'
    : online === undefined ? 'Chat cá nhân' : online ? 'Đang hoạt động' : 'Không hoạt động'

  if (showSearch) return <MessageSearch contact={contact} messages={messages} onClose={() => setShowSearch(false)} onSelect={onSearchSelect} />

  return (
    <aside className={styles.panel} aria-label="Thông tin hội thoại">
      <header className={styles.header}>
        <h2>Thông tin hội thoại</h2>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Đóng thông tin hội thoại">
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>
      </header>

      <div className={styles.scroll}>
        <div className={styles.summary}>
          <UserAvatar
            className={styles.bigAvatar}
            style={{ background: isGroup ? '#7a5af8' : '#0068ff' }}
            username={isGroup ? null : contact.name}
            fallback={isGroup ? <i className="fa-solid fa-users" aria-hidden="true" /> : initials(contact.name)}
          >
            {!isGroup && online !== undefined && <span className={`${styles.dot} ${online ? styles.dotOnline : ''}`} />}
          </UserAvatar>
          <h3 className={styles.name}>{contact.name}</h3>
          <span className={`${styles.status} ${!isGroup && online ? styles.statusOnline : ''}`}>{status}</span>
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.action} onClick={() => setShowSearch(true)}>
            <span className={styles.actionIcon}>
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            </span>
            Tìm tin nhắn
          </button>
          {isGroup && room && isOwner && (
            <button type="button" className={styles.action} onClick={() => setShowInvite(true)}>
              <span className={styles.actionIcon}>
                <i className="fa-solid fa-user-plus" aria-hidden="true" />
              </span>
              Mời thành viên
            </button>
          )}
          {isGroup && room && !isOwner && (
            <button type="button" className={`${styles.action} ${styles.leaveAction}`} onClick={handleLeave} disabled={leaving}>
              <span className={styles.actionIcon}>
                <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
              </span>
              {leaving ? 'Đang rời...' : confirming ? 'Bấm lần nữa' : 'Rời nhóm'}
            </button>
          )}
        </div>
        {room && roomError && <p className={styles.error}>{roomError}</p>}

        {isGroup && (
          <Section
            title={`Thành viên nhóm${room ? ` (${room.members.length})` : ''}`}
            icon="fa-solid fa-user-group"
            open={open.members}
            onToggle={() => toggle('members')}
          >
            {!room && !roomError && <p className={styles.empty}>Đang tải thành viên...</p>}
            {!room && roomError && <p className={styles.error}>{roomError}</p>}
            {room && (
              <ul className={styles.members}>
                {room.members.map((member) => (
                  <li key={member} className={styles.member}>
                    <UserAvatar
                      className={styles.smallAvatar}
                      style={{ background: AVATAR_COLORS[member.length % AVATAR_COLORS.length] }}
                      username={member}
                      fallback={initials(member)}
                    />
                    <span className={styles.memberName}>
                      {member}
                      {member.toLowerCase() === me.toLowerCase() && <span className={styles.muted}> (Bạn)</span>}
                    </span>
                    {member === room.owner && <span className={styles.ownerBadge}>Trưởng nhóm</span>}
                    {isOwner && member !== room.owner && onKick && (
                      <button
                        type="button"
                        className={`${styles.kickButton} ${confirmKick === member ? styles.kickConfirm : ''}`}
                        onClick={() => handleKick(member)}
                        aria-label={`Xóa ${member} khỏi nhóm`}
                        title={confirmKick === member ? 'Bấm lần nữa để xác nhận' : 'Xóa khỏi nhóm'}
                      >
                        {confirmKick === member ? 'Xác nhận' : <i className="fa-solid fa-user-xmark" aria-hidden="true" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        <ChatArchive key={`${contact.type}:${contact.name}`} contact={contact} messages={messages} />
      </div>
      {showInvite && room && (
        <InviteMemberPopup room={contact.name} members={room.members} suggestions={suggestions} onClose={() => setShowInvite(false)} />
      )}
    </aside>
  )
}
