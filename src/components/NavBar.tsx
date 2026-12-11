import { NavLink } from 'react-router-dom'
import styles from '../assets/css/navbar.module.scss'
import UserAvatar from './UserAvatar'
import { auth } from '../auth/auth'

export default function NavBar(){
    return(
        <div className={styles.menu}>
            <div className={styles.listPage}>
                <NavLink to="/chats" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label="Chat"><i className="fa-solid fa-message"></i></NavLink>
                <NavLink to="/friends" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label="Danh sách bạn bè"><i className="fa-solid fa-user-group"></i></NavLink>
                <NavLink to="/settings" className={({ isActive }) => `${styles.listItem} ${isActive ? styles.active : ''}`} aria-label="Cài đặt"><i className="fa-solid fa-gear"></i></NavLink>
            </div>
            <span className={styles.profile} title={auth.user ?? undefined}>
                <UserAvatar
                    username={auth.user}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden' }}
                    fallback={<i className="fa-solid fa-user"/>}
                />
            </span>
        </div>
    )
}