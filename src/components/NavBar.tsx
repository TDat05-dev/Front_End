import { NavLink } from 'react-router-dom'
import styles from '../assets/css/navbar.module.scss'
import UserAvatar from './UserAvatar'
import { totalUnread } from '../store/chatSlice'
import { useAppSelector } from '../store/hooks'
import { selectCurrentUser } from '../store/authSlice'
import { useDisplayName } from '../hooks/useDisplayName'

export default function NavBar(){
    const unread = useAppSelector(totalUnread)
    const currentUser = useAppSelector(selectCurrentUser)
    const displayName = useDisplayName(currentUser)
    return(
        <div className={styles.menu}>
            <div className={styles.listPage}>
                <NavLink to="/chats" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label={unread > 0 ? `Chat, ${unread} tin chưa đọc` : 'Chat'}>
                    <span className={styles.chatIcon}>
                        <i className="fa-solid fa-message" aria-hidden="true"></i>
                        {unread > 0 && <span className={styles.badge} aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
                    </span>
                </NavLink>
                <NavLink to="/friends" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label="Danh sách bạn bè"><i className="fa-solid fa-user-group"></i></NavLink>
                <NavLink to="/settings" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label="Cài đặt"><i className="fa-solid fa-gear"></i></NavLink>
            </div>
            <span className={styles.profile} title={displayName || undefined}>
                <UserAvatar
                    username={currentUser}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden' }}
                    fallback={<i className="fa-solid fa-user"/>}
                />
            </span>
        </div>
    )
}