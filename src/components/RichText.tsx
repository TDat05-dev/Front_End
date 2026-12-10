import type { ReactNode } from 'react'
import { findSticker } from '../data/stickers'
import type { MessagePart, RichBlock } from '../utils/richMessage'
import styles from '../assets/css/ChatPage.module.scss'

function renderParts(parts: MessagePart[]) {
  return parts.map((part, index) => {
    if (part.type === 'sticker') {
      const sticker = findSticker(part.id)
      return sticker
        ? <img key={index} className={styles.inlineSticker} src={sticker.url} alt={sticker.name} title={sticker.name} width={40} height={40} draggable={false} />
        : <span key={index}>[Sticker]</span>
    }
    let node: ReactNode = part.text
    if (part.b) node = <strong>{node}</strong>
    if (part.i) node = <em>{node}</em>
    if (part.u) node = <u>{node}</u>
    if (part.s) node = <s>{node}</s>
    if (part.link) node = <a href={part.link} target="_blank" rel="noopener noreferrer">{node}</a>
    return <span key={index}>{node}</span>
  })
}

export default function RichText({ blocks }: { blocks: RichBlock[] }) {
  if (blocks.length === 1 && blocks[0].type === 'p') {
    return <p className={styles.messageText}>{renderParts(blocks[0].parts)}</p>
  }

  const items: ReactNode[] = []
  let index = 0
  while (index < blocks.length) {
    const block = blocks[index]
    if (block.type === 'ul' || block.type === 'ol') {
      const list: RichBlock[] = []
      while (index < blocks.length && blocks[index].type === block.type) {
        list.push(blocks[index])
        index++
      }
      const children = list.map((item, itemIndex) => <li key={itemIndex}>{renderParts(item.parts)}</li>)
      items.push(block.type === 'ul' ? <ul key={items.length}>{children}</ul> : <ol key={items.length}>{children}</ol>)
      continue
    }
    if (block.type === 'h') items.push(<strong key={items.length} className={styles.richHeading}>{renderParts(block.parts)}</strong>)
    else if (block.type === 'quote') items.push(<blockquote key={items.length}>{renderParts(block.parts)}</blockquote>)
    else items.push(<p key={items.length}>{block.parts.length > 0 ? renderParts(block.parts) : ' '}</p>)
    index++
  }

  return <div className={`${styles.messageText} ${styles.richText}`}>{items}</div>
}
