import { useState, type CSSProperties, type ReactNode } from 'react'
import { useAvatar } from '../hooks/useAvatar'

type Props = {
  username?: string | null
  className?: string
  style?: CSSProperties
  fallback: ReactNode
  children?: ReactNode
}

const IMAGE_STYLE: CSSProperties = {
  display: 'block',
  width: '100%',
  height: '100%',
  borderRadius: 'inherit',
  objectFit: 'cover',
}

export default function UserAvatar({ username, className, style, fallback, children }: Props) {
  const avatar = useAvatar(username)
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const showImage = avatar !== '' && avatar !== brokenUrl

  return (
    <span className={className} style={style}>
      {showImage ? (
        <img
          src={avatar}
          alt={username ? `Ảnh đại diện của ${username}` : 'Ảnh đại diện'}
          style={IMAGE_STYLE}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBrokenUrl(avatar)}
        />
      ) : (
        fallback
      )}
      {children}
    </span>
  )
}
