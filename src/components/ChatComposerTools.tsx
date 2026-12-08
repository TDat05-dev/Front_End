import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { IMAGE_ACCEPT } from '../services/imageUpload'
import { FILE_ACCEPT } from '../services/fileUpload'
import { VIDEO_ACCEPT } from '../services/videoUpload'
import { STICKERS } from '../data/stickers'
import styles from '../assets/css/ChatPage.module.scss'

type Props = {
  disabled: boolean
  uploading?: boolean
  // Component chỉ lo chọn file; upload + gửi tin do ChatPage xử lý (tách trách nhiệm UI / nghiệp vụ).
  onImageSelected?: (file: File) => void
  onStickerSelected?: (id: string) => void
  onFileSelected?: (file: File) => void
  onVideoSelected?: (file: File) => void
}

export default function ChatComposerTools({ disabled, uploading = false, onImageSelected, onStickerSelected, onFileSelected, onVideoSelected }: Props) {
  const [panel, setPanel] = useState<'attachments' | 'stickers' | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const attachmentButtonRef = useRef<HTMLButtonElement>(null)
  const stickerButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!panel) return

    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setPanel(null)
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setPanel(null)
      const trigger = panel === 'attachments' ? attachmentButtonRef : stickerButtonRef
      trigger.current?.focus()
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [panel])

  function handlePickImage() {
    setPanel(null)
    imageInputRef.current?.click()
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) onImageSelected?.(file)
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) onFileSelected?.(file)
  }

  function handleVideoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) onVideoSelected?.(file)
  }

  return (
    <div className={styles.composerTools} ref={containerRef}>
      <input ref={imageInputRef} type="file" accept={IMAGE_ACCEPT} hidden onChange={handleImageChange} />
      <input ref={fileInputRef} type="file" accept={FILE_ACCEPT} hidden onChange={handleFileChange} />
      <input ref={videoInputRef} type="file" accept={VIDEO_ACCEPT} hidden onChange={handleVideoChange} />
      <button
        ref={attachmentButtonRef}
        type="button"
        className={`${styles.inputButton} ${panel === 'attachments' ? styles.composerToolActive : ''}`}
        aria-label="Đính kèm"
        title="Đính kèm"
        aria-expanded={panel === 'attachments'}
        aria-controls={panel === 'attachments' ? 'chat-attachment-panel' : undefined}
        disabled={disabled || uploading}
        onClick={() => setPanel(panel === 'attachments' ? null : 'attachments')}
      >
        <i className={uploading ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-paperclip'} aria-hidden="true" />
      </button>

      <button
        ref={stickerButtonRef}
        type="button"
        className={`${styles.inputButton} ${panel === 'stickers' ? styles.composerToolActive : ''}`}
        aria-label="Sticker"
        title="Sticker"
        aria-expanded={panel === 'stickers'}
        aria-controls={panel === 'stickers' ? 'chat-sticker-panel' : undefined}
        disabled={disabled}
        onClick={() => setPanel(panel === 'stickers' ? null : 'stickers')}
      >
        <i className="fa-regular fa-face-smile" aria-hidden="true" />
      </button>

      {panel === 'attachments' && (
        <div id="chat-attachment-panel" className={styles.attachmentPanel} role="group" aria-label="Chọn loại đính kèm">
          <button type="button" className={styles.attachmentOption} disabled={!onImageSelected} onClick={handlePickImage}>
            <i className="fa-regular fa-image" aria-hidden="true" />
            <span>Hình ảnh</span>
          </button>
          <button type="button" className={styles.attachmentOption} disabled={disabled || uploading || !onFileSelected} onClick={() => {
            setPanel(null)
            fileInputRef.current?.click()
          }}>
            <i className="fa-regular fa-file-lines" aria-hidden="true" />
            <span>File</span>
          </button>
          <button type="button" className={styles.attachmentOption} disabled={disabled || uploading || !onVideoSelected} onClick={() => {
            setPanel(null)
            videoInputRef.current?.click()
          }}>
            <i className="fa-solid fa-video" aria-hidden="true" />
            <span>Video</span>
          </button>
        </div>
      )}

      {panel === 'stickers' && (
        <section id="chat-sticker-panel" className={styles.composerStickerPanel} aria-label="Bảng sticker">
          <header className={styles.composerPanelHeader}>
            <strong>Sticker</strong>
            <button type="button" className={styles.inputButton} aria-label="Đóng bảng sticker" onClick={() => {
              setPanel(null)
              stickerButtonRef.current?.focus()
            }}>
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </header>
          <div className={styles.stickerGrid}>
            {STICKERS.map((sticker) => (
              <button
                key={sticker.id}
                type="button"
                className={styles.stickerItem}
                aria-label={`Chèn sticker ${sticker.name}`}
                title={sticker.name}
                disabled={disabled || !onStickerSelected}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setPanel(null)
                  onStickerSelected?.(sticker.id)
                }}
              >
                <img src={sticker.url} alt="" width={64} height={64} loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
