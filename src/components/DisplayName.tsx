import { useDisplayName } from '../hooks/useDisplayName'

type Props = {
  username: string
  className?: string
}

export default function DisplayName({ username, className }: Props) {
  const displayName = useDisplayName(username)
  return (
    <span className={className} title={displayName !== username ? `@${username}` : undefined}>
      {displayName}
    </span>
  )
}
