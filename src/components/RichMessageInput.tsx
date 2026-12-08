import { useEffect, useRef, useState } from 'react'
import ChatComposerTools from './ChatComposerTools'
import { findSticker } from '../data/stickers'
import { buildRichMessage, hasContent, type MessagePart } from '../utils/richMessage'
import styles from '../assets/css/ChatPage.module.scss'

type Props = {
  disabled: boolean
  uploading: boolean
  onSend: (content: string) => boolean
  onImageSelected: (file: File) => void
  onFileSelected: (file: File) => void
  onVideoSelected?: (file: File) => void
}

function readParts(editor: HTMLDivElement): MessagePart[] {
  const parts: MessagePart[] = []
  function addText(text: string) {
    const last = parts[parts.length - 1]
    if (last?.type === 'text') last.text += text
    else if (text) parts.push({ type: 'text', text })
  }
  function readNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      addText(node.textContent ?? '')
      return
    }
    if (!(node instanceof HTMLElement)) return
    const id = node.dataset.stickerId
    if (id && findSticker(id)) {
      parts.push({ type: 'sticker', id })
      return
    }
    if (node.tagName === 'BR') {
      addText('\n')
      return
    }
    if ((node.tagName === 'DIV' || node.tagName === 'P') && parts.length > 0) {
      const last = parts[parts.length - 1]
      if (last.type !== 'text' || !last.text.endsWith('\n')) addText('\n')
    }
    node.childNodes.forEach(readNode)
  }
  editor.childNodes.forEach(readNode)
  return parts
}

export default function RichMessageInput({ disabled, uploading, onSend, onImageSelected, onFileSelected, onVideoSelected }: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const savedRangeRef = useRef<Range | null>(null)
  const composingRef = useRef(false)
  const [canSend, setCanSend] = useState(false)

  function updateContent() {
    const editor = editorRef.current
    if (!editor) return
    const filled = hasContent(readParts(editor))
    setCanSend(filled)
    if (!filled && editor.textContent === '') {
      editor.replaceChildren()
      savedRangeRef.current = null
    }
  }

  useEffect(() => {
    function saveSelection() {
      const editor = editorRef.current
      const selection = window.getSelection()
      if (!editor || !selection || selection.rangeCount === 0) return
      const range = selection.getRangeAt(0)
      if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
        savedRangeRef.current = range.cloneRange()
      }
    }
    document.addEventListener('selectionchange', saveSelection)
    return () => document.removeEventListener('selectionchange', saveSelection)
  }, [])

  function insertNode(node: Node) {
    const editor = editorRef.current
    if (!editor || disabled) return
    const saved = savedRangeRef.current?.cloneRange()
    editor.focus()
    const range = saved && editor.contains(saved.startContainer) && editor.contains(saved.endContainer)
      ? saved : document.createRange()
    if (range !== saved) {
      range.selectNodeContents(editor)
      range.collapse(false)
    }
    range.deleteContents()
    range.insertNode(node)
    range.setStartAfter(node)
    range.collapse(true)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    savedRangeRef.current = range.cloneRange()
    updateContent()
  }

  function insertSticker(id: string) {
    const sticker = findSticker(id)
    if (!sticker || disabled) return
    const wrapper = document.createElement('span')
    wrapper.contentEditable = 'false'
    wrapper.dataset.stickerId = sticker.id
    wrapper.className = styles.editorSticker
    const image = document.createElement('img')
    image.src = sticker.url
    image.alt = sticker.name
    image.width = 32
    image.height = 32
    image.draggable = false
    wrapper.append(image)
    insertNode(wrapper)
  }

  function submit() {
    const editor = editorRef.current
    if (!editor || disabled || composingRef.current) return
    const parts = readParts(editor)
    if (!hasContent(parts)) return
    if (onSend(buildRichMessage(parts))) {
      editor.replaceChildren()
      savedRangeRef.current = null
      setCanSend(false)
      editor.focus()
    }
  }

  return (
    <form className={styles.messageInput} onSubmit={(event) => {
      event.preventDefault()
      submit()
    }}>
      <ChatComposerTools disabled={disabled} uploading={uploading} onImageSelected={onImageSelected} onFileSelected={onFileSelected} onVideoSelected={onVideoSelected} onStickerSelected={insertSticker} />
      <div className={styles.richInputWrapper}>
        <div
          ref={editorRef}
          className={styles.richEditor}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-label="Nhập tin nhắn"
          aria-multiline="true"
          aria-disabled={disabled}
          data-placeholder="Nhập tin nhắn..."
          onInput={updateContent}
          onCompositionStart={() => { composingRef.current = true }}
          onCompositionEnd={() => {
            composingRef.current = false
            updateContent()
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || composingRef.current) return
            event.preventDefault()
            if (event.shiftKey) insertNode(document.createTextNode('\n'))
            else submit()
          }}
          onPaste={(event) => {
            event.preventDefault()
            const text = event.clipboardData.getData('text/plain')
            if (text) insertNode(document.createTextNode(text))
          }}
          onDrop={(event) => event.preventDefault()}
        />
      </div>
      <button type="submit" className={styles.inputButton} aria-label="Gửi tin nhắn" disabled={disabled || !canSend}>
        <i className="fa-solid fa-paper-plane" aria-hidden="true" />
      </button>
    </form>
  )
}
