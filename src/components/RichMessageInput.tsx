import { useEffect, useRef, useState } from 'react'
import ChatComposerTools from './ChatComposerTools'
import DisplayName from './DisplayName'
import { findSticker } from '../data/stickers'
import { buildRichMessage, hasContent, safeLink, type ReplyInfo } from '../utils/richMessage'
import { readEditorBlocks } from '../utils/editorBlocks'
import { MARKS, cleanEmptyChars, marksAt, toggleMark, type Mark } from '../utils/editorMarks'
import styles from '../assets/css/ChatPage.module.scss'

type Props = {
  disabled: boolean
  uploading: boolean
  onSend: (content: string) => boolean
  onImageSelected: (file: File) => void
  onFileSelected: (file: File) => void
  onVideoSelected?: (file: File) => void
  reply?: ReplyInfo | null
  onCancelReply?: () => void
}

type FormatKey = 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'link' | 'insertUnorderedList' | 'insertOrderedList'

const FORMATS: { key: FormatKey; icon: string; label: string }[] = [
  { key: 'bold', icon: 'fa-bold', label: 'In đậm (Ctrl+B)' },
  { key: 'italic', icon: 'fa-italic', label: 'In nghiêng (Ctrl+I)' },
  { key: 'underline', icon: 'fa-underline', label: 'Gạch chân (Ctrl+U)' },
  { key: 'strikeThrough', icon: 'fa-strikethrough', label: 'Gạch ngang' },
  { key: 'link', icon: 'fa-link', label: 'Chèn liên kết' },
  { key: 'insertUnorderedList', icon: 'fa-list-ul', label: 'Danh sách dấu chấm' },
  { key: 'insertOrderedList', icon: 'fa-list-ol', label: 'Danh sách số' },
]

export default function RichMessageInput({ disabled, uploading, onSend, onImageSelected, onFileSelected, onVideoSelected, reply, onCancelReply }: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const savedRangeRef = useRef<Range | null>(null)
  const composingRef = useRef(false)
  const [canSend, setCanSend] = useState(false)
  const [showFormat, setShowFormat] = useState(false)
  const [active, setActive] = useState<Partial<Record<FormatKey, boolean>>>({})
  const [linkValue, setLinkValue] = useState<string | null>(null)
  const [linkError, setLinkError] = useState(false)

  function updateContent() {
    const editor = editorRef.current
    if (!editor) return
    const filled = hasContent(readEditorBlocks(editor))
    setCanSend(filled)
    if (!filled && editor.textContent === '' && !editor.querySelector('blockquote, ul, ol')) {
      editor.replaceChildren()
      savedRangeRef.current = null
    }
  }

  function closestInEditor(selector: string) {
    const editor = editorRef.current
    const node = window.getSelection()?.anchorNode
    if (!editor || !node) return false
    const element = node instanceof Element ? node : node.parentElement
    const found = element?.closest(selector)
    return Boolean(found && editor.contains(found))
  }

  function scrollToCaret() {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    let rect = range.getBoundingClientRect()
    if (rect.top === 0 && rect.bottom === 0) {
      const node = range.startContainer
      const element = node instanceof Element ? node : node.parentElement
      if (!element || !editor.contains(element)) return
      rect = element.getBoundingClientRect()
    }
    const box = editor.getBoundingClientRect()
    if (rect.bottom > box.bottom) editor.scrollTop += rect.bottom - box.bottom
    else if (rect.top < box.top) editor.scrollTop -= box.top - rect.top
  }

  function updateActive() {
    const editor = editorRef.current
    if (!editor) return
    const selection = window.getSelection()
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    setActive({
      ...marksAt(editor, range ? range.startContainer : null),
      link: closestInEditor('a'),
      insertUnorderedList: closestInEditor('ul'),
      insertOrderedList: closestInEditor('ol'),
    })
  }

  useEffect(() => {
    if (reply) editorRef.current?.focus()
  }, [reply])

  useEffect(() => {
    function saveSelection() {
      const editor = editorRef.current
      const selection = window.getSelection()
      if (!editor || !selection || selection.rangeCount === 0) return
      const range = selection.getRangeAt(0)
      if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
        savedRangeRef.current = range.cloneRange()
        updateActive()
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

  function restoreSelection() {
    const editor = editorRef.current
    if (!editor) return false
    const current = window.getSelection()
    if (document.activeElement === editor && current && current.rangeCount > 0 && editor.contains(current.getRangeAt(0).commonAncestorContainer)) return true
    editor.focus()
    const saved = savedRangeRef.current
    if (saved && editor.contains(saved.startContainer) && editor.contains(saved.endContainer)) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(saved.cloneRange())
    }
    return true
  }

  function applyFormat(key: FormatKey) {
    if (disabled || !restoreSelection()) return
    const editor = editorRef.current
    if (editor && MARKS.includes(key as Mark)) {
      toggleMark(editor, key as Mark)
      updateContent()
      updateActive()
      return
    }
    if (editor && editor.childNodes.length === 0 && (key === 'insertUnorderedList' || key === 'insertOrderedList')) {
      const line = document.createElement('div')
      line.append(document.createElement('br'))
      editor.append(line)
      const range = document.createRange()
      range.setStart(line, 0)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    if (key === 'link') {
      if (active.link) document.execCommand('unlink')
      else {
        const selection = window.getSelection()
        if (selection && selection.rangeCount > 0) savedRangeRef.current = selection.getRangeAt(0).cloneRange()
        setLinkValue('')
        setLinkError(false)
        return
      }
    } else {
      document.execCommand(key)
    }
    updateContent()
    updateActive()
  }

  function clearFormat() {
    const editor = editorRef.current
    if (disabled || !editor || !restoreSelection()) return
    MARKS.forEach((mark) => toggleMark(editor, mark, 'remove'))
    document.execCommand('unlink')
    if (active.insertUnorderedList) document.execCommand('insertUnorderedList')
    if (active.insertOrderedList) document.execCommand('insertOrderedList')
    updateContent()
    updateActive()
  }

  function confirmLink() {
    const url = safeLink(linkValue ?? '')
    if (!url) {
      setLinkError(true)
      return
    }
    if (!restoreSelection()) return
    const selection = window.getSelection()
    if (selection && selection.rangeCount > 0 && !selection.getRangeAt(0).collapsed) {
      document.execCommand('createLink', false, url)
      updateContent()
    } else {
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.textContent = url
      insertNode(anchor)
      insertNode(document.createTextNode(' '))
    }
    setLinkValue(null)
    updateActive()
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
    const blocks = readEditorBlocks(editor)
    if (!hasContent(blocks)) return
    if (onSend(buildRichMessage(blocks, reply))) {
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
      {reply && (
        <div className={styles.replyBar}>
          <i className="fa-solid fa-reply" aria-hidden="true" />
          <div className={styles.replyBarText}>
            <strong>Đang trả lời <DisplayName username={reply.name} /></strong>
            <span>{reply.text || '[Tin nhắn]'}</span>
          </div>
          <button type="button" className={styles.formatButton} aria-label="Hủy trả lời" title="Hủy trả lời (Esc)" onClick={onCancelReply}>
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      )}
      {showFormat && (
        <div className={styles.formatBar} role="toolbar" aria-label="Định dạng tin nhắn">
          {FORMATS.map((format) => (
            <button
              key={format.key}
              type="button"
              className={styles.formatButton}
              aria-label={format.label}
              title={format.label}
              aria-pressed={Boolean(active[format.key])}
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyFormat(format.key)}
            >
              <i className={`fa-solid ${format.icon}`} aria-hidden="true" />
            </button>
          ))}
          <span className={styles.formatDivider} />
          <button type="button" className={styles.formatButton} aria-label="Xóa định dạng" title="Xóa định dạng" disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={clearFormat}>
            <i className="fa-solid fa-text-slash" aria-hidden="true" />
          </button>
          {linkValue !== null && (
            <div className={styles.linkInput}>
              <input
                type="url"
                autoFocus
                placeholder="Dán liên kết, ví dụ https://..."
                aria-label="Địa chỉ liên kết"
                aria-invalid={linkError}
                value={linkValue}
                onChange={(event) => {
                  setLinkValue(event.target.value)
                  setLinkError(false)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    confirmLink()
                  }
                  if (event.key === 'Escape') setLinkValue(null)
                }}
              />
              <button type="button" onClick={confirmLink}>Chèn</button>
              <button type="button" aria-label="Hủy" onClick={() => setLinkValue(null)}>
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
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
          onInput={(event) => {
            cleanEmptyChars(event.currentTarget)
            updateContent()
          }}
          onCompositionStart={() => { composingRef.current = true }}
          onCompositionEnd={() => {
            composingRef.current = false
            updateContent()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && reply) {
              event.preventDefault()
              onCancelReply?.()
              return
            }
            const shortcut: Record<string, Mark> = { b: 'bold', i: 'italic', u: 'underline' }
            const mark = (event.ctrlKey || event.metaKey) && !event.altKey ? shortcut[event.key.toLowerCase()] : undefined
            if (mark) {
              event.preventDefault()
              applyFormat(mark)
              return
            }
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || composingRef.current) return
            event.preventDefault()
            if (!event.shiftKey) {
              submit()
              return
            }
            document.execCommand('insertParagraph')
            scrollToCaret()
            updateContent()
            updateActive()
          }}
          onPaste={(event) => {
            event.preventDefault()
            const text = event.clipboardData.getData('text/plain')
            if (text) insertNode(document.createTextNode(text))
          }}
          onDrop={(event) => event.preventDefault()}
        />
      </div>
      <button
        type="button"
        className={`${styles.inputButton} ${showFormat ? styles.inputButtonActive : ''}`}
        aria-label="Định dạng tin nhắn"
        title="Định dạng tin nhắn"
        aria-pressed={showFormat}
        onClick={() => {
          setShowFormat((value) => !value)
          setLinkValue(null)
        }}
      >
        <i className="fa-solid fa-font" aria-hidden="true" />
      </button>
      <button type="submit" className={styles.inputButton} aria-label="Gửi tin nhắn" disabled={disabled || !canSend}>
        <i className="fa-solid fa-paper-plane" aria-hidden="true" />
      </button>
    </form>
  )
}
