import { useEffect, useState } from 'react'
import { getLinkPreview, webUrl, type Preview } from '../services/linkPreview'
import { parseRichMessage } from '../utils/richMessage'
import { parseImageMessage } from '../utils/chatMessage'
import { parseFileMessage } from '../utils/fileMessage'
import styles from '../assets/css/ChatPage.module.scss'

function findUrl(content: string) {
  if (parseImageMessage(content) || parseFileMessage(content)) return null
  const parts = parseRichMessage(content)
  const text = parts
    ? parts.map((part) => part.type === 'text' ? part.text : ' ').join('')
    : content
  const match = text.match(/https?:\/\/[^\s<>"']+/i)
  return match ? webUrl(match[0].replace(/[.,!?;:。)\]}]+$/, '')) : null
}

export default function LinkPreview({ content }: { content: string }) {
  const url = findUrl(content)
  const [preview, setPreview] = useState<{ url: string; data: Preview } | null>(null)

  useEffect(() => {
    if (!url) return
    let ignore = false
    getLinkPreview(url).then((data) => {
      if (!ignore && data) setPreview({ url, data })
    })
    return () => { ignore = true }
  }, [url])

  if (!url) return null
  const data = preview?.url === url ? preview.data : null

  return (
    <a className={styles.linkPreview} href={url} target="_blank" rel="noopener noreferrer">
      {data?.image && (
        <img key={data.image} className={styles.linkPreviewImage} src={data.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true }} />
      )}
      <span className={styles.linkPreviewDetails}>
        <small>{data?.site || new URL(url).hostname}</small>
        <strong>{data?.title || url}</strong>
        {data?.description && <span>{data.description}</span>}
      </span>
    </a>
  )
}
