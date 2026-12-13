import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import NavBar from '../../components/NavBar'
import styles from '../../assets/css/FriendsPage.module.scss'
import { useSocket } from '../../hooks/useSocket'
import UserSearchPopup from '../../components/UserSearchPopup'
import GroupPopup from '../../components/GroupPopup'
import GroupInfoPopup from '../../components/GroupInfoPopup'
import { isRoomMember } from '../../services/rooms'
import { auth } from '../../auth/auth'
import { getAddedContacts } from '../../data/addedContacts'
import { setKickedRoom } from '../../store/chatSlice'
import { useAppDispatch, useAppSelector } from '../../store/hooks'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import UserAvatar from '../../components/UserAvatar'
import type { Contact, ContactType } from '../../data/contacts'

type SortOrder = 'asc' | 'desc'
type TabKey = 'all' | ContactType

const AVATAR_COLORS = ['#0068ff', '#12b76a', '#f79009', '#ee46bc', '#7a5af8', '#06aed4']

function normalize(text: string) {
  return text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
}

function initials(name: string) {
  const words = name.split(/[_-]+/).filter(Boolean)
  if (words.length > 1) {
    return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

function Avatar({ contact, online = false }: { contact: Contact; online?: boolean }) {
  return (
      <span className={styles.avatarWrapper}>
        <UserAvatar
          className={styles.avatar}
          style={{ background: AVATAR_COLORS[contact.name.length % AVATAR_COLORS.length] }}
          username={contact.type === 0 ? contact.name : null}
          fallback={contact.type === 1 ? <i className="fa-solid fa-users" aria-hidden="true" /> : initials(contact.name)}
        />
        {online && <span className={styles.online} aria-hidden="true" />}
      </span>
  )
}

export default function FriendsPage() {
  const navigate = useNavigate()
  const openChat = (contact: Contact) => navigate('/chats', { state: { open: { name: contact.name, type: contact.type } } })
  const [keyword, setKeyword] = useState('')
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc')
  const [tab, setTab] = useState<TabKey>('all')
  const { data, loading, error, reload } = useSocket<Contact[]>('GET_USER_LIST')

  const [showSearch, setShowSearch] = useState(false)
  const [showGroup, setShowGroup] = useState(false)
  const [added, setAdded] = useState(() => getAddedContacts(auth.user ?? ''))
  const [infoRoom, setInfoRoom] = useState<string | null>(null)
  const [roomsVersion, setRoomsVersion] = useState(0)
  const [myRooms, setMyRooms] = useState<{ key: string; names: string[] } | null>(null)
  const me = auth.user ?? ''
  const dispatch = useAppDispatch()
  const kickedRoom = useAppSelector((state) => state.chat.kickedRoom)

  const serverContacts: Contact[] = (data ?? []).map((c) => ({ ...c, type: Number(c.type) as ContactType }))
  const roomNames = serverContacts.filter((c) => c.type === 1).map((c) => c.name)
  const roomsKey = `${roomsVersion}|${roomNames.join('|')}`
  const checkingRooms = !loading && !error && myRooms?.key !== roomsKey

  useEffect(() => {
    if (loading) return
    let ignore = false
    const names = roomsKey.split('|').slice(1).filter(Boolean)
    const check = async () => {
      const mine: string[] = []
      for (const name of names) {
        const member = await isRoomMember(name, me).catch(() => false)
        if (ignore) return
        if (member) mine.push(name)
      }
      if (!ignore) setMyRooms({ key: roomsKey, names: mine })
    }
    void check()
    return () => {
      ignore = true
    }
  }, [roomsKey, loading, me])

  const joinedRooms = myRooms?.key === roomsKey ? myRooms.names : []
  const contacts: Contact[] = [
    ...serverContacts.filter((c) => c.type === 0 || (joinedRooms.includes(c.name) && c.name !== kickedRoom)),
    ...added.filter((a) => !serverContacts.some((c) => c.type === 0 && c.name === a.name)),
  ]
  const online = useOnlineStatus(contacts.filter((c) => c.type === 0).map((c) => c.name))

  const query = keyword.trim()
  const peopleCount = contacts.filter((c) => c.type === 0).length
  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: 'all', label: 'Tất cả', count: contacts.length },
    { key: 0, label: 'Cá nhân', count: peopleCount },
    { key: 1, label: 'Nhóm', count: contacts.length - peopleCount },
  ]

  const sorted = contacts
      .filter((c) => tab === 'all' || c.type === tab)
      .filter((c) => normalize(c.name).includes(normalize(query)))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' }) * (sortOrder === 'asc' ? 1 : -1))

  const sections: { letter: string; contacts: Contact[] }[] = []
  for (const contact of sorted) {
    const letter = normalize(contact.name)[0].toUpperCase()
    const last = sections[sections.length - 1]
    if (last && last.letter === letter) {
      last.contacts.push(contact)
    } else {
      sections.push({ letter, contacts: [contact] })
    }
  }

  return (
      <>
        <NavBar />

        <div className={styles.page}>
          <header className={styles.header}>
            <i className="fa-solid fa-address-book" aria-hidden="true" />
            <h1>Danh bạ</h1>
            <button type="button" className={`${styles.searchUserButton} ${styles.groupButton}`} onClick={() => setShowGroup(true)}>
              <i className="fa-solid fa-users" aria-hidden="true" />
              <span>Nhóm</span>
            </button>
            <button type="button" className={styles.searchUserButton} onClick={() => setShowSearch(true)}>
              <i className="fa-solid fa-user-plus" aria-hidden="true" />
              <span>Tìm người dùng</span>
            </button>
          </header>

          <div className={styles.body}>
            <div className={styles.tabs} role="tablist" aria-label="Lọc danh bạ">
              {tabs.map((t) => (
                  <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.key}
                      className={`${styles.tab} ${tab === t.key ? styles.tabActive : ''}`}
                      onClick={() => setTab(t.key)}
                  >
                    {t.label} ({t.count})
                  </button>
              ))}
            </div>

            <section className={styles.panel}>
              <div className={styles.toolbar}>
                <label className={styles.filter}>
                  <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
                  <input
                      type="search"
                      placeholder={tab === 1 ? 'Tìm nhóm' : 'Tìm theo tên người dùng'}
                      aria-label="Tìm trong danh bạ"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                  />
                </label>

                <label className={styles.select}>
                  <i className="fa-solid fa-arrow-down-a-z" aria-hidden="true" />
                  <select
                      aria-label="Sắp xếp"
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  >
                    <option value="asc">Tên (A-Z)</option>
                    <option value="desc">Tên (Z-A)</option>
                  </select>
                </label>
              </div>

              {loading && <p className={styles.empty}>Đang tải danh bạ...</p>}
              {checkingRooms && tab !== 0 && <p className={styles.empty}>Đang kiểm tra các nhóm bạn tham gia...</p>}
              {error && <p className={styles.empty}>{error}</p>}

              {!loading && !error && !(checkingRooms && tab === 1) && sections.length === 0 && (
                  <p className={styles.empty}>{query ? 'Không có kết quả phù hợp' : 'Danh bạ trống'}</p>
              )}

              {sections.map((section) => (
                  <div key={section.letter} className={styles.group}>
                    <h3 className={styles.letter}>{section.letter}</h3>
                    <ul className={styles.list}>
                      {section.contacts.map((contact) => (
                          <li key={`${contact.type}-${contact.name}`} className={styles.item}>
                            <button type="button" className={styles.openChat} onClick={() => openChat(contact)} aria-label={`Nhắn tin với ${contact.name}`}>
                              <Avatar contact={contact} online={contact.type === 0 && online[contact.name] === true} />
                              <div className={styles.info}>
                                <span className={styles.name}>{contact.name}</span>
                                {contact.type === 0 && online[contact.name] === true
                                    ? <span className={`${styles.sub} ${styles.subOnline}`}>Đang hoạt động</span>
                                    : <span className={styles.sub}>{contact.type === 1 ? 'Nhóm' : 'Cá nhân'}</span>}
                              </div>
                            </button>
                            {contact.type === 1 && (
                                <button type="button" className={styles.infoButton} aria-label={`Thông tin nhóm ${contact.name}`} onClick={() => setInfoRoom(contact.name)}>
                                  <i className="fa-solid fa-circle-info" aria-hidden="true" />
                                </button>
                            )}
                          </li>
                      ))}
                    </ul>
                  </div>
              ))}
            </section>
          </div>
        </div>
        {showGroup && (
            <GroupPopup
                onClose={() => setShowGroup(false)}
                onDone={() => {
                  dispatch(setKickedRoom(null))
                  reload()
                  setRoomsVersion((v) => v + 1)
                  setTab(1)
                }}
            />
        )}
        {infoRoom && infoRoom !== kickedRoom && (
            <GroupInfoPopup
                name={infoRoom}
                onClose={() => setInfoRoom(null)}
                onLeft={() => {
                  setInfoRoom(null)
                  reload()
                  setRoomsVersion((v) => v + 1)
                }}
            />
        )}
        {showSearch && (
            <UserSearchPopup
                contacts={serverContacts}
                loading={loading}
                onClose={() => setShowSearch(false)}
                onAdded={() => setAdded(getAddedContacts(auth.user ?? ''))}
            />
        )}
      </>
  )
}
