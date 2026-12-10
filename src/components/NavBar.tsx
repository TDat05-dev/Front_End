import { Link } from 'react-router-dom'
import { useState } from 'react'
import styles from '../assets/css/navbar.module.css'
import ProfilePopup from './ProfilePopup'
import UserAvatar from './UserAvatar'
import { auth } from '../auth/auth'

export default function NavBar(){
    const [showProfile, setShowProfile] = useState(false)
    return(
        <>
        <div className={styles.menu}>
            <div className={styles.listPage}>
                <Link to="/chats" className={styles.listItem} aria-label="Chat"><i className="fa-solid fa-message"></i></Link>
                <Link to="/friends" className={styles.listItem} aria-label="Danh sách bạn bè"><i className="fa-solid fa-user-group"></i></Link>
                <Link to="/settings" className={styles.listItem} aria-label="Cài đặt"><i className="fa-solid fa-gear"></i></Link>
            </div>
            <button type="button" className={styles.profile} aria-label="Thông tin cá nhân" onClick={() => setShowProfile(true)}>
                <UserAvatar
                    username={auth.user}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden' }}
                    fallback={<i className="fa-solid fa-user"/>}
                />
            </button>
        </div>

            {showProfile && (
            <ProfilePopup
                onClose={() => setShowProfile(false)}
            />
            )}
        </>
    )
}