import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { auth } from '../../auth/auth'
import { uploadImage } from '../../services/imageUpload'
import styles from '../../assets/css/SettingsPage.module.scss'
import {
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  getProfile,
  saveProfile,
  type Gender,
  type Profile,
} from '../../utils/profile'

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: '', label: 'Chưa chọn' },
  { value: 'male', label: 'Nam' },
  { value: 'female', label: 'Nữ' },
  { value: 'other', label: 'Khác' },
]

const MIN_BIRTHDAY = '1900-01-01'

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const AVATAR_MAX_SIZE = 2 * 1024 * 1024

function initials(name: string) {
  const words = name.trim().split(/[\s_-]+/).filter(Boolean)
  if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  return name.trim().slice(0, 2).toUpperCase() || '?'
}

function todayISO() {
  const now = new Date()
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
  return now.toISOString().slice(0, 10)
}

type Status = { type: 'success' | 'error'; message: string } | null

export default function AccountSection() {
  const username = auth.user ?? ''
  const [form, setForm] = useState<Profile>(() => getProfile(username))
  const [status, setStatus] = useState<Status>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)
  const today = todayISO()

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const persistAvatar = (avatar: string) => {
    const saved = getProfile(username)
    if (!saveProfile(username, { ...saved, avatar })) return false
    setForm((prev) => ({ ...prev, avatar }))
    return true
  }

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    if (!file || uploadingAvatar) return

    if (!AVATAR_TYPES.includes(file.type)) {
      setStatus({ type: 'error', message: 'Ảnh đại diện chỉ hỗ trợ JPG, PNG hoặc WEBP' })
      return
    }
    if (file.size === 0 || file.size > AVATAR_MAX_SIZE) {
      setStatus({ type: 'error', message: 'Ảnh đại diện phải nhỏ hơn 2MB' })
      return
    }

    setStatus(null)
    setUploadingAvatar(true)
    setPreviewUrl(URL.createObjectURL(file))
    try {
      const image = await uploadImage(file)
      if (!mountedRef.current || auth.user !== username) return
      if (!persistAvatar(image.url)) {
        setStatus({ type: 'error', message: 'Trình duyệt không cho phép lưu dữ liệu, vui lòng thử lại' })
        return
      }
      setStatus({ type: 'success', message: 'Đã cập nhật ảnh đại diện' })
    } catch (error: unknown) {
      if (mountedRef.current) {
        setStatus({ type: 'error', message: error instanceof Error ? error.message : 'Không tải được ảnh lên' })
      }
    } finally {
      if (mountedRef.current) {
        setUploadingAvatar(false)
        setPreviewUrl(null)
      }
    }
  }

  const handleRemoveAvatar = () => {
    if (uploadingAvatar) return
    if (!persistAvatar('')) {
      setStatus({ type: 'error', message: 'Trình duyệt không cho phép lưu dữ liệu, vui lòng thử lại' })
      return
    }
    setStatus({ type: 'success', message: 'Đã xoá ảnh đại diện' })
  }

  const update = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setStatus(null)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()

    const displayName = form.displayName.trim().replace(/\s+/g, ' ')
    if (!displayName) {
      setStatus({ type: 'error', message: 'Vui lòng nhập tên hiển thị' })
      return
    }
    if (form.birthday && (form.birthday < MIN_BIRTHDAY || form.birthday > today)) {
      setStatus({ type: 'error', message: 'Ngày sinh không hợp lệ' })
      return
    }

    const profile: Profile = { ...form, displayName, bio: form.bio.trim(), avatar: getProfile(username).avatar }
    if (!saveProfile(username, profile)) {
      setStatus({ type: 'error', message: 'Trình duyệt không cho phép lưu dữ liệu, vui lòng thử lại' })
      return
    }

    setForm(profile)
    setStatus({ type: 'success', message: 'Đã lưu thay đổi' })
  }

  return (
    <form className={styles.card} onSubmit={handleSubmit} noValidate>
      <h2 className={styles.cardTitle}>Thông tin tài khoản</h2>

      <div className={styles.avatarRow}>
        <span className={styles.avatarBox}>
          {previewUrl || form.avatar ? (
            <img className={styles.avatar} src={previewUrl ?? form.avatar} alt="Ảnh đại diện" referrerPolicy="no-referrer" />
          ) : (
            <span className={styles.avatar}>{initials(form.displayName || username)}</span>
          )}
          {uploadingAvatar && (
            <span className={styles.avatarLoading} aria-hidden="true">
              <i className="fa-solid fa-spinner fa-spin" />
            </span>
          )}
        </span>
        <div>
          <input ref={avatarInputRef} type="file" accept={AVATAR_TYPES.join(',')} hidden onChange={(e) => void handleAvatarChange(e)} />
          <div className={styles.avatarActions}>
            <button type="button" className={styles.secondaryButton} disabled={uploadingAvatar} onClick={() => avatarInputRef.current?.click()}>
              <i className="fa-solid fa-camera" aria-hidden="true" /> {uploadingAvatar ? 'Đang tải lên...' : 'Đổi ảnh đại diện'}
            </button>
            {form.avatar && !uploadingAvatar && (
              <button type="button" className={styles.secondaryButton} onClick={handleRemoveAvatar}>
                <i className="fa-regular fa-trash-can" aria-hidden="true" /> Xoá ảnh
              </button>
            )}
          </div>
          <p className={styles.hint}>JPG, PNG hoặc WEBP, tối đa 2MB</p>
        </div>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Tên hiển thị</span>
        <input
          className={styles.input}
          name="displayName"
          value={form.displayName}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          onChange={(e) => update('displayName', e.target.value)}
        />
      </label>

      <div className={styles.fieldRow}>
        <label className={styles.field}>
          <span className={styles.label}>Ngày sinh</span>
          <input
            className={styles.input}
            type="date"
            name="birthday"
            value={form.birthday}
            min={MIN_BIRTHDAY}
            max={today}
            onChange={(e) => update('birthday', e.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Giới tính</span>
          <select
            className={styles.input}
            name="gender"
            value={form.gender}
            onChange={(e) => update('gender', e.target.value as Gender)}
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Giới thiệu bản thân</span>
        <textarea
          className={`${styles.input} ${styles.textarea}`}
          name="bio"
          value={form.bio}
          maxLength={BIO_MAX_LENGTH}
          placeholder="Viết vài dòng về bạn..."
          onChange={(e) => update('bio', e.target.value)}
        />
        <span className={styles.counter}>{form.bio.length}/{BIO_MAX_LENGTH}</span>
      </label>

      <p className={styles.note}>
        <i className="fa-solid fa-circle-info" aria-hidden="true" /> Thông tin này chỉ được lưu trên trình duyệt của thiết bị này.
      </p>

      {status && (
        <p className={status.type === 'success' ? styles.success : styles.error} role={status.type === 'error' ? 'alert' : 'status'}>
          {status.message}
        </p>
      )}

      <div className={styles.actions}>
        <button type="submit" className={styles.primaryButton}>Lưu thay đổi</button>
      </div>
    </form>
  )
}
