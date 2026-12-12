import {useEffect, useRef, useState} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import NavBar from '../../components/NavBar'
import RichMessageInput from '../../components/RichMessageInput'
import LinkPreview from '../../components/LinkPreview'
import { useAudioCall } from '../../components/AudioCallProvider'
import { readCallSignal } from '../../utils/callSignal'
import { callMessageText, formatCallDuration, parseCallMessage } from '../../utils/callMessage'
import { onCallHistory } from '../../services/callHistory'
import { searchMessageKey, type SearchMessage } from '../../utils/messageSearch'
import { parseReply, parseRichBlocks, parseRichMessage, type ReplyInfo } from '../../utils/richMessage'
import RichText from '../../components/RichText'
import { auth } from '../../auth/auth'
import {on, request, send,} from '../../services/socket'
import type { Contact } from '../../data/contacts'
import { getAddedContacts } from '../../data/addedContacts'
import ChatInfoPanel from '../../components/ChatInfoPanel'
import UserAvatar from '../../components/UserAvatar'
import { requestMessageHistory } from '../../services/chatHistory'
import { getRoomInfo, hasMember, isKicked, leaveIfKicked, leaveRoom, roomInfo } from '../../services/rooms'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { uploadImage } from '../../services/imageUpload'
import { uploadVideo } from '../../services/videoUpload'
import { buildVideoMessage, parseVideoMessage } from '../../utils/videoMessage'
import { buildImageMessage, parseImageMessage } from '../../utils/chatMessage'
import { uploadFile } from '../../services/fileUpload'
import { buildFileMessage, parseFileMessage, formatFileSize } from '../../utils/fileMessage'
import { buildJoinMessage, buildKickMessage, memberEventText, parseInviteMessage, parseMemberEvent } from '../../utils/groupMessage'
import styles from '../../assets/css/ChatPage.module.scss'

type Message = {
  id?: number
  name: string
  to: string
  mes: string
  type: 0 | 1
  createAt?: string
}

type DisplayMessage = Message & {
  localKey: string
  pending?: boolean
}

function normalize(value: string) {
  return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
}

function conversationKey(contact: Pick<Contact, 'name' | 'type'>) {
  return `${contact.type}:${contact.name}`
}

function initials(name: string) {
  return name.trim().slice(0, 2).toUpperCase()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function roomMessages(data: unknown): unknown[] | null {
  if (!isRecord(data)) return null
  const list = data.chatData ?? data.chatMess
  if (list === null || list === undefined) return []
  return Array.isArray(list) ? list : null
}

function parseMessage(value: unknown): Message | null {
  if (!isRecord(value)) return null
  if (typeof value.mes === 'string' && readCallSignal(value.mes)) return null

  const type = Number(value.type)

  if (
      typeof value.name !== 'string' ||
      typeof value.to !== 'string' ||
      typeof value.mes !== 'string' ||
      (type !== 0 && type !== 1)
  ) {
    return null
  }

  return {
    name: value.name,
    to: value.to,
    mes: value.mes,
    type,
    id: typeof value.id === 'number' && value.id > 0 ? value.id : undefined,
    createAt:
        typeof value.createAt === 'string'
            ? value.createAt
            : undefined,
  }
}

function belongsTo(
    message: Message,
    contact: Contact,
    currentUser: string,
) {
  if (contact.type === 1) {
    return message.type === 1 && message.to === contact.name
  }
  return message.type === 0 && (
      (message.name === currentUser && message.to === contact.name) || (message.name === contact.name && message.to === currentUser)
  )
}

function toDisplay(message: Message): DisplayMessage {
  return {
    ...message,
    localKey: crypto.randomUUID(),
  }
}

function latestMessage(messages: Message[]): Message | undefined {
  return messages.reduce<Message | undefined>((latest, message) => {
    if (!latest) return message
    const timeOrder = (message.createAt ?? '').localeCompare(latest.createAt ?? '')
    if (timeOrder > 0 || (timeOrder === 0 && (message.id ?? 0) > (latest.id ?? 0))) {
      return message
    }
    return latest
  }, undefined)
}

function previewText(mes: string) {
  const call = parseCallMessage(mes)
  if (call) return callMessageText(call)
  const invite = parseInviteMessage(mes)
  if (invite) return `[Lời mời] ${invite.room}`
  const event = parseMemberEvent(mes)
  if (event) return event.kind === 'kick' ? `${event.user} đã bị mời ra khỏi nhóm` : `${event.user} đã tham gia nhóm`
  const file = parseFileMessage(mes)
  if (file) return `[File] ${file.name}`
  if (parseImageMessage(mes)) return '[Hình ảnh]'
  if (parseVideoMessage(mes)) return '[Video]'
  const parts = parseRichMessage(mes)
  return parts ? parts.map((part) => part.type === 'text' ? part.text : '[Sticker]').join('') : mes
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Đã xảy ra lỗi'
}

export default function ChatPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { startCall, busy: calling } = useAudioCall()
  const [openTarget] = useState<Contact | null>(() => {
    const open = (location.state as { open?: { name?: unknown; type?: unknown } } | null)?.open
    if (!open || typeof open.name !== 'string' || !open.name) return null
    return { name: open.name, type: open.type === 1 ? 1 : 0, actionTime: '' }
  })
  const [contacts, setContacts] = useState<Contact[]>(() => (openTarget ? [openTarget] : []))
  const [selected, setSelected] = useState<Contact | null>(null)
  const [messages, setMessages] = useState<DisplayMessage[]>([])
  const [searchTarget, setSearchTarget] = useState<{ key: string } | null>(null)
  const messageElementsRef = useRef(new Map<string, HTMLDivElement>())
  const searchScrollRef = useRef(false)
  const [keyword, setKeyword] = useState('')
  const [conversationFilter, setConversationFilter] = useState<'all' | 'unread'>('all')
  const [loadingList, setLoadingList] = useState(true)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [chatError, setChatError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<ReplyInfo | null>(null)
  const [replyTarget, setReplyTarget] = useState<string | null>(null)
  const [kickNotice, setKickNotice] = useState<string | null>(null)
  const [showInfo, setShowInfo] = useState(() => window.innerWidth > 1100)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [joiningRoom, setJoiningRoom] = useState<string | null>(null)
  const fileUploadBusyRef = useRef(false)
  const mediaUploadBusyRef = useRef(false)
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
  const [lastMessages, setLastMessages] = useState<Record<string, Message>>({})
  const previewVersionsRef = useRef<Record<string, number>>({})
  const readableConversationRef = useRef<string | null>(null)
  const receivedIdsRef = useRef(new Set<string>())
  const selectedRef = useRef<Contact | null>(null)
  const historyBusyRef = useRef(false)
  const mountedRef = useRef(false)
  const endRef = useRef<HTMLDivElement>(null)
  const messageAreaRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)
  const messageCountRef = useRef(0)
  const [showJump, setShowJump] = useState(false)
  const [unseenCount, setUnseenCount] = useState(0)
  const currentUser = auth.user ?? ''
  const uploading = uploadingImage || uploadingVideo

  function updateLivePreview(contact: Contact, message: Message) {
    const key = conversationKey(contact)
    previewVersionsRef.current[key] = (previewVersionsRef.current[key] ?? 0) + 1
    setLastMessages((previous) => ({ ...previous, [key]: message }))
  }

  function updateHistoryPreview(contact: Contact, history: Message[], version: number) {
    const key = conversationKey(contact)
    if ((previewVersionsRef.current[key] ?? 0) !== version) return
    const last = latestMessage(history)
    setLastMessages((previous) => {
      if (last) return { ...previous, [key]: last }
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  function clearUnread(key: string) {
    setUnreadCounts((previous) => {
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  useEffect(() => {
    function markVisibleConversationRead() {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      const key = readableConversationRef.current
      if (key) clearUnread(key)
    }

    document.addEventListener('visibilitychange', markVisibleConversationRead)
    window.addEventListener('focus', markVisibleConversationRead)

    return () => {
      document.removeEventListener('visibilitychange', markVisibleConversationRead)
      window.removeEventListener('focus', markVisibleConversationRead)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const offCallHistory = onCallHistory((message) => {
      if (!mountedRef.current || auth.user !== message.name) return
      const contact: Contact = { name: message.to, type: 0, actionTime: message.createAt }
      updateLivePreview(contact, message)
      setContacts((previous) => [contact, ...previous.filter((item) => conversationKey(item) !== conversationKey(contact))])
      const active = selectedRef.current
      if (!active || !belongsTo(message, active, message.name)) return
      const localKey = crypto.randomUUID()
      setMessages((previous) => [...previous, { ...message, localKey, pending: true }])
      confirmSent(contact, localKey, message.mes)
    })
    const handleKicked = async (room: string, me: string) => {
      await new Promise((resolve) => setTimeout(resolve, 800))
      const info = await getRoomInfo(room).catch(() => null)
      if (!info || !isKicked(info, me)) return
      await leaveRoom(room).catch(() => undefined)
      if (!mountedRef.current) return
      const key = conversationKey({ name: room, type: 1 })
      setContacts((previous) => previous.filter((item) => conversationKey(item) !== key))
      const active = selectedRef.current
      if (active && conversationKey(active) === key) {
        selectedRef.current = null
        readableConversationRef.current = null
        setSelected(null)
        setMessages([])
      }
      setKickNotice(`Bạn đã bị mời ra khỏi nhóm ${room}`)
    }
    const offMessage = on('SEND_CHAT', (response) => {
      if (!mountedRef.current) return
      if (response.status !== 'success') {
        setChatError(response.mes || 'Máy chủ từ chối gửi tin nhắn',)
        return
      }
      const message = parseMessage(response.data)
      const me = auth.user
      if (!message || !me) return
      if (!message.createAt) message.createAt = new Date().toISOString().slice(0, 19).replace('T', ' ')
      if (message.type === 0) {
        if (message.name !== me && message.to !== me) return
        if (message.name === me && message.to === me) return
      }
      const memberEvent = message.type === 1 ? parseMemberEvent(message.mes) : null
      if (memberEvent?.kind === 'kick' && memberEvent.user.toLowerCase() === me.toLowerCase()) {
        void handleKicked(message.to, me)
        return
      }
      const contactName = message.type === 1 || message.name === me ? message.to : message.name
      const contact: Contact = {
        name: contactName,
        type: message.type,
        actionTime: message.createAt ?? '',
      }
      const key = conversationKey(contact)
      if (message.id !== undefined) {
        const messageKey = `${key}:${message.id}`
        const receivedIds = receivedIdsRef.current
        if (receivedIds.has(messageKey)) return
        receivedIds.add(messageKey)
        if (receivedIds.size > 2000) {
          const oldest = receivedIds.values().next().value
          if (oldest !== undefined) receivedIds.delete(oldest)
        }
      }

      const isReading = readableConversationRef.current === key &&
          document.visibilityState === 'visible' && document.hasFocus()

      if (message.name !== me && !isReading) {
        setUnreadCounts((previous) => ({
          ...previous,
          [key]: (previous[key] ?? 0) + 1,
        }))
      }

      updateLivePreview(contact, message)
      setContacts((previous) => [
        contact,
        ...previous.filter(
            (item) =>
                conversationKey(item) !== conversationKey(contact),
        ),
      ])

      const active = selectedRef.current
      if (!active || !belongsTo(message, active, me)) return
      setMessages((previous) => {

        const pendingIndex = message.name === me ? previous.findIndex((item) => item.pending && item.name === message.name && item.to === message.to && item.type === message.type && item.mes === message.mes,) : -1
        if (pendingIndex >= 0) {
          return previous.map((item, index) =>
              index === pendingIndex ?
                  {
                    ...message,
                    localKey: item.localKey,
                  }
                  : item,
          )
        }
        if (message.id !== undefined && previous.some((item) => item.id === message.id)) {
          return previous
        }
        return [...previous, toDisplay(message)]
      })
    })

    const offRateLimit = on('RATE_LIMIT', (response) => {
      setChatError(
          response.mes ||
          'Bạn thao tác quá nhanh. Hãy chờ rồi thử lại.',
      )
    })
    const offSpam = on('BLOCK_SPAM', (response) => {
      setChatError(response.mes || 'Bạn đã bị chặn thao tác.')
    })

    const offAuth = on('AUTH', (response) => {
      if (response.status === 'error') {
        setNotice('Đang xác thực lại kết nối...')
      }
    })

    const offRelogin = on('RE_LOGIN', (response) => {
      if (response.status === 'success') {
        setNotice('Kết nối đã phục hồi. Bấm lại vào cuộc trò chuyện để tải tin nhắn mới nhất.')
      } else {
        setChatError('Phiên đã hết hạn. Vui lòng đăng nhập lại.')
      }
    })
    return () => {
      mountedRef.current = false
      offCallHistory()
      offMessage()
      offRateLimit()
      offSpam()
      offAuth()
      offRelogin()
    }
  }, [])
  useEffect(() => {
    let ignore = false
    void loadContacts(() => ignore)
    if (openTarget) {
      navigate('/chats', { replace: true, state: null })
      void openConversation(openTarget)
    }
    return () => {
      ignore = true
    }
  }, [])
  const selectedKey = selected ? conversationKey(selected) : ''
  const [jumpKey, setJumpKey] = useState(selectedKey)
  if (jumpKey !== selectedKey) {
    setJumpKey(selectedKey)
    setShowJump(false)
    setUnseenCount(0)
  }
  useEffect(() => {
    stickToBottomRef.current = true
    messageCountRef.current = 0
  }, [selectedKey])

  useEffect(() => {
    const added = messages.length - messageCountRef.current
    messageCountRef.current = messages.length
    if (searchTarget && searchScrollRef.current) {
      messageElementsRef.current.get(searchTarget.key)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      searchScrollRef.current = false
      return
    }
    const last = messages.at(-1)
    if (stickToBottomRef.current || (added > 0 && last?.name === currentUser)) {
      endRef.current?.scrollIntoView({ block: 'end' })
      return
    }
    if (added > 0) setUnseenCount((count) => count + added)
  }, [messages, searchTarget, currentUser])

  function handleMessageScroll() {
    const area = messageAreaRef.current
    if (!area) return
    const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 120
    stickToBottomRef.current = nearBottom
    setShowJump((current) => (current === !nearBottom ? current : !nearBottom))
    if (nearBottom) setUnseenCount((count) => (count === 0 ? count : 0))
  }

  function scrollToLatest() {
    stickToBottomRef.current = true
    setUnseenCount(0)
    setShowJump(false)
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }

  function showSearchMessage(message: SearchMessage) {
    const contact = selectedRef.current
    if (!contact || !belongsTo(message, contact, currentUser)) return
    const key = searchMessageKey(message)
    searchScrollRef.current = true
    setMessages((previous) => previous.some((item) => searchMessageKey(item) === key)
      ? previous
      : [...previous, toDisplay(message)].sort((a, b) =>
        (a.createAt ?? '').localeCompare(b.createAt ?? '') || (a.id ?? 0) - (b.id ?? 0),
      ))
    setSearchTarget({ key })
    if (window.innerWidth <= 1100) setShowInfo(false)
  }

  async function loadContacts(
      isIgnored: () => boolean = () => !mountedRef.current,
  ) {
    const me = auth.user

    if (!me) {
      setContacts([])
      setLoadingList(false)
      return
    }

    setLoadingList(true)
    setListError(null)

    try {
      const response = await request<unknown>('GET_USER_LIST')
      if (response.status !== 'success') {
        throw new Error(
            response.mes || 'Không tải được danh sách hội thoại',
        )
      }
      if (!Array.isArray(response.data)) {
        throw new Error('Danh sách hội thoại không đúng định dạng')
      }
      const rooms: Contact[] = []
      for (const item of response.data) {
        if (!isRecord(item) || Number(item.type) !== 1 || typeof item.name !== 'string' || !item.name.trim()) continue
        if (rooms.some((room) => room.name === item.name)) continue
        rooms.push({
          name: item.name,
          type: 1,
          actionTime: typeof item.actionTime === 'string' ? item.actionTime : '',
        })
      }

      const candidates: Contact[] = []
      for (const item of response.data) {
        if (
            !isRecord(item) ||
            Number(item.type) !== 0 ||
            typeof item.name !== 'string' ||
            !item.name.trim() ||
            item.name === me
        ) {
          continue
        }
        if (candidates.some((contact) => contact.name === item.name)) {
          continue
        }
        candidates.push({
          name: item.name,
          type: 0,
          actionTime: '',
        })
      }

      const verified: Contact[] = []

      for (const contact of candidates) {
        if (isIgnored() || auth.user !== me) return

        const previewVersion = previewVersionsRef.current[conversationKey(contact)] ?? 0
        const historyResponse = await requestMessageHistory(
            'GET_PEOPLE_CHAT_MES',
            contact.name,
        )

        if (isIgnored() || auth.user !== me) return

        if (historyResponse.status !== 'success') {
          throw new Error(
              historyResponse.mes ||
              `Không kiểm tra được lịch sử với ${contact.name}`,
          )
        }

        if (!Array.isArray(historyResponse.data)) {
          throw new Error(
              `Lịch sử với ${contact.name} không đúng định dạng`,
          )
        }

        const personalMessages = historyResponse.data
            .map(parseMessage)
            .filter((message): message is Message =>
                message !== null && belongsTo(message, contact, me),
            )

        updateHistoryPreview(contact, personalMessages, previewVersion)
        if (personalMessages.length === 0) continue

        const lastMessageTime = personalMessages.reduce(
            (latest, message) => {
              const time = message.createAt ?? ''
              return time > latest ? time : latest
            },
            '',
        )
        verified.push({
          ...contact,
          actionTime: lastMessageTime,
        })
      }
      for (const room of rooms) {
        if (isIgnored() || auth.user !== me) return
        const previewVersion = previewVersionsRef.current[conversationKey(room)] ?? 0
        const roomResponse = await requestMessageHistory('GET_ROOM_CHAT_MES', room.name).catch(() => null)
        if (isIgnored() || auth.user !== me) return
        if (roomResponse?.status !== 'success') continue
        const info = roomInfo(roomResponse.data)
        if (info && (leaveIfKicked(room.name, info, me) || !hasMember(info.members, me))) continue
        const rawRoom = roomMessages(roomResponse.data)
        if (!rawRoom) {
          verified.push(room)
          continue
        }
        const history = rawRoom
            .map(parseMessage)
            .filter((message): message is Message => message !== null && belongsTo(message, room, me))
        updateHistoryPreview(room, history, previewVersion)
        verified.push({ ...room, actionTime: latestMessage(history)?.createAt ?? room.actionTime })
      }

      if (isIgnored() || auth.user !== me) return
      verified.sort((a, b) =>
          b.actionTime.localeCompare(a.actionTime),
      )
      const added = getAddedContacts(me).filter((contact) => !verified.some((item) => item.type === 0 && item.name === contact.name))
      setContacts((previous) => {
        const recent = previous.filter(
            (contact) =>
                !verified.some((item) => conversationKey(item) === conversationKey(contact)) &&
                !added.some((item) => conversationKey(item) === conversationKey(contact)),
        )
        return [...recent, ...added, ...verified]
      })
    } catch (error: unknown) {
      if (!isIgnored() && auth.user === me) {
        setListError(
            `Chưa thể xác minh danh sách hội thoại: ${getErrorMessage(error)}`,
        )
      }
    } finally {
      if (!isIgnored()) {
        setLoadingList(false)
      }
    }
  }
  async function openConversation(contact: Contact) {
    if (historyBusyRef.current) return
    historyBusyRef.current = true
    searchScrollRef.current = false
    setSearchTarget(null)
    readableConversationRef.current = null

    const sameConversation = selectedRef.current !== null && conversationKey(selectedRef.current) === conversationKey(contact)

    selectedRef.current = contact
    setSelected(contact)
    setLoadingHistory(true)
    setChatError(null)
    setNotice(null)

    if (!sameConversation) {
      setMessages([])
      setReplyTo(null)
    }

    try {
      const event = contact.type === 1 ? 'GET_ROOM_CHAT_MES' : 'GET_PEOPLE_CHAT_MES'

      const previewVersion = previewVersionsRef.current[conversationKey(contact)] ?? 0
      const response = await requestMessageHistory(event, contact.name)

      if (!mountedRef.current) return

      if (response.status !== 'success') {
        throw new Error(response.mes || 'Không tải được lịch sử tin nhắn',)
      }

      let rawMessages: unknown

      if (contact.type === 1) {
        if (!isRecord(response.data) || response.data.name !== contact.name) {
          throw new Error('Dữ liệu phòng chat không đúng định dạng',)
        }
        rawMessages = roomMessages(response.data)
      } else {
        rawMessages = response.data
      }
      if (!Array.isArray(rawMessages)) {
        throw new Error('Lịch sử tin nhắn không đúng định dạng',)
      }

      const history = rawMessages
          .map(parseMessage)
          .filter((message): message is Message =>
              message !== null && belongsTo(message, contact, currentUser),
          )
          .sort((a, b) =>
              (a.createAt ?? '').localeCompare(b.createAt ?? '') || (a.id ?? 0) - (b.id ?? 0),
          )
          .map(toDisplay)

      updateHistoryPreview(contact, history, previewVersion)
      const key = conversationKey(contact)
      readableConversationRef.current = key
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        clearUnread(key)
      }

      setMessages((previous) => {
        const extra = previous.filter((live) =>
            !history.some((saved) =>
                saved.id !== undefined &&
                live.id !== undefined &&
                saved.id === live.id,
            ),
        )
        return [...history, ...extra].sort((a, b) =>
          (a.createAt ?? '').localeCompare(b.createAt ?? '') || (a.id ?? 0) - (b.id ?? 0),
        )
      })
    } catch (error: unknown) {
      if (mountedRef.current) {
        setChatError(getErrorMessage(error))
      }
    } finally {
      historyBusyRef.current = false

      if (mountedRef.current) {
        setLoadingHistory(false)
      }
    }
  }
  function confirmSent(contact: Contact, localKey: string, text: string) {
    const event = contact.type === 1 ? 'GET_ROOM_CHAT_MES' : 'GET_PEOPLE_CHAT_MES'
    setTimeout(() => {
      requestMessageHistory(event, contact.name)
        .then((response) => {
          if (!mountedRef.current || response.status !== 'success') return
          const raw = contact.type === 1 ? roomMessages(response.data) : response.data
          if (!Array.isArray(raw)) return
          const sent = raw
            .map(parseMessage)
            .filter((message): message is Message =>
              message !== null && message.name === currentUser && message.mes === text && belongsTo(message, contact, currentUser),
            )
          setMessages((previous) => {
            const saved = sent.find((message) => !previous.some((item) => item.id === message.id))
            if (!saved) return previous
            return previous.map((item) => (item.localKey === localKey && item.pending ? { ...saved, localKey } : item))
          })
        })
        .catch(() => undefined)
    }, 800)
  }

  function sendMessage(contact: Contact, mes: string): boolean {
    const me = auth.user
    if (!auth.isAuthenticated || !me) return false
    try {
      send('SEND_CHAT', {
        type: contact.type === 1 ? 'room' : 'people',
        to: contact.name,
        mes,
      })
    } catch {
      return false
    }
    updateLivePreview(contact, {
      name: me,
      to: contact.name,
      mes,
      type: contact.type,
    })
    const active = selectedRef.current
    if (active && conversationKey(active) === conversationKey(contact)) {
      const localKey = crypto.randomUUID()
      setMessages((previous) => [
        ...previous,
        {
          localKey,
          pending: true,
          name: me,
          to: contact.name,
          mes,
          type: contact.type,
        },
      ])
      confirmSent(contact, localKey, mes)
    }
    setContacts((previous) => [
      contact,
      ...previous.filter(
          (item) =>
              conversationKey(item) !== conversationKey(contact),
      ),
    ])
    return true
  }

  function leaveConversation(contact: Contact) {
    const key = conversationKey(contact)
    setContacts((previous) => previous.filter((item) => conversationKey(item) !== key))
    clearUnread(key)
    selectedRef.current = null
    readableConversationRef.current = null
    setSelected(null)
    setMessages([])
    setNotice(null)
    setReplyTo(null)
  }

  function closeConversation() {
    selectedRef.current = null
    readableConversationRef.current = null
    setSelected(null)
    setMessages([])
    setNotice(null)
    setReplyTo(null)
  }

  function startReply(message: DisplayMessage) {
    setReplyTo({
      name: message.name,
      text: previewText(message.mes).replace(/\s+/g, ' ').trim().slice(0, 120),
      ...(message.id !== undefined ? { id: message.id } : {}),
      ...(message.createAt ? { time: message.createAt } : {}),
    })
  }

  function jumpToReply(reply: ReplyInfo, from: string) {
    const others = messages.filter((item) => item.localKey !== from && item.name === reply.name)
    const found = (reply.id !== undefined ? others.find((item) => item.id === reply.id) : undefined) ??
      (reply.time ? others.find((item) => item.createAt === reply.time) : undefined) ??
      others.find((item) => previewText(item.mes).replace(/\s+/g, ' ').trim().startsWith(reply.text.slice(0, 40)))
    if (!found) {
      setNotice('Không tìm thấy tin nhắn gốc trong phần tin nhắn đã tải.')
      return
    }
    const key = searchMessageKey(found)
    messageElementsRef.current.get(key)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setReplyTarget(key)
    window.setTimeout(() => setReplyTarget((current) => (current === key ? null : current)), 2000)
  }

  function handleSend(content: string): boolean {
    const contact = selectedRef.current
    if (!contact || !content.trim() || historyBusyRef.current) return false
    setChatError(null)
    if (!sendMessage(contact, content)) {
      setChatError(
          'Không thể gửi tin nhắn. Nội dung nhập vẫn được giữ lại.',
      )
      return false
    }
    setReplyTo(null)
    return true
  }

  async function handleImageSelected(file: File) {
    const contact = selectedRef.current
    const me = auth.user
    if (!contact || !me || !auth.isAuthenticated || uploading || fileUploadBusyRef.current || mediaUploadBusyRef.current) return

    mediaUploadBusyRef.current = true
    setUploadingImage(true)
    setChatError(null)
    try {
      const image = await uploadImage(file)
      if (!mountedRef.current || auth.user !== me || !auth.isAuthenticated) return
      if (!sendMessage(contact, buildImageMessage(image))) {
        setChatError('Ảnh đã tải lên nhưng chưa gửi được tin nhắn')
      }
    } catch (error: unknown) {
      if (mountedRef.current && auth.user === me) setChatError(getErrorMessage(error))
    } finally {
      mediaUploadBusyRef.current = false
      if (mountedRef.current) setUploadingImage(false)
    }
  }

  async function handleVideoSelected(file: File) {
    const contact = selectedRef.current
    const me = auth.user
    if (!contact || !me || !auth.isAuthenticated || uploading || fileUploadBusyRef.current || mediaUploadBusyRef.current) return

    mediaUploadBusyRef.current = true
    setVideoProgress(0)
    setUploadingVideo(true)
    setChatError(null)
    try {
      const video = await uploadVideo(file, (percent) => {
        if (mountedRef.current) setVideoProgress(percent)
      })
      if (!mountedRef.current || auth.user !== me || !auth.isAuthenticated) return
      if (!sendMessage(contact, buildVideoMessage(video))) {
        setChatError('Video đã tải lên nhưng chưa gửi được tin nhắn')
      }
    } catch (error: unknown) {
      if (mountedRef.current && auth.user === me) setChatError(getErrorMessage(error))
    } finally {
      mediaUploadBusyRef.current = false
      if (mountedRef.current) setUploadingVideo(false)
    }
  }

  async function handleFileSelected(file: File) {
    const contact = selectedRef.current
    const me = auth.user
    if (!contact || !me || !auth.isAuthenticated || uploading || fileUploadBusyRef.current) return

    fileUploadBusyRef.current = true
    setUploadingFile(true)
    setChatError(null)
    try {
      const uploaded = await uploadFile(file)
      if (!mountedRef.current || auth.user !== me || !auth.isAuthenticated) return
      if (!sendMessage(contact, buildFileMessage(uploaded))) {
        setChatError('File đã tải lên nhưng chưa gửi được tin nhắn')
      }
    } catch (error: unknown) {
      if (mountedRef.current && auth.user === me) setChatError(getErrorMessage(error))
    } finally {
      fileUploadBusyRef.current = false
      if (mountedRef.current) setUploadingFile(false)
    }
  }

  async function joinInvitedRoom(room: string) {
    if (joiningRoom) return
    setJoiningRoom(room)
    setChatError(null)
    try {
      const res = await request<unknown>('JOIN_ROOM', { name: room })
      if (res.status !== 'success') throw new Error(res.mes || 'Không vào được nhóm')
      if (!mountedRef.current) return
      const contact: Contact = { name: room, type: 1, actionTime: '' }
      setContacts((previous) => [contact, ...previous.filter((item) => conversationKey(item) !== conversationKey(contact))])
      if (auth.user) sendMessage(contact, buildJoinMessage(auth.user))
      void openConversation(contact)
    } catch (error: unknown) {
      if (mountedRef.current) setChatError(getErrorMessage(error))
    } finally {
      if (mountedRef.current) setJoiningRoom(null)
    }
  }

  function renderContent(message: DisplayMessage) {
    const call = parseCallMessage(message.mes)
    if (call) {
      const outgoing = message.name === currentUser
      return (
        <div className={styles.callMessage}>
          <span className={`${styles.callMessageIcon} ${call.status === 'unanswered' ? styles.callMessageMissed : ''}`}>
            <i className={`fa-solid ${call.status === 'ended' ? 'fa-phone' : 'fa-phone-slash'}`} aria-hidden="true" />
          </span>
          <div>
            <strong>{call.status === 'ended' ? 'Cuộc gọi thoại' : outgoing ? 'Cuộc gọi chưa kết nối' : 'Cuộc gọi nhỡ'}</strong>
            <small>{outgoing ? 'Cuộc gọi đi' : 'Cuộc gọi đến'}{call.status === 'ended' ? ` · ${formatCallDuration(call.duration)}` : ''}</small>
          </div>
        </div>
      )
    }
    const invite = parseInviteMessage(message.mes)
    if (invite) {
      const mine = message.name === currentUser
      const joined = contacts.some((contact) => contact.type === 1 && contact.name.toLowerCase() === invite.room.toLowerCase())
      return (
        <div className={styles.inviteCard}>
          <span className={styles.inviteIcon}>
            <i className="fa-solid fa-users" aria-hidden="true" />
          </span>
          <span className={styles.inviteInfo}>
            <strong>{invite.room}</strong>
            <small>{mine ? `Bạn đã mời ${message.to} vào nhóm` : `${message.name} mời bạn vào nhóm`}</small>
          </span>
          {!mine && (
            <button type="button" className={styles.inviteJoin} disabled={joined || joiningRoom !== null} onClick={() => void joinInvitedRoom(invite.room)}>
              {joined ? 'Đã tham gia' : joiningRoom === invite.room ? 'Đang vào...' : 'Tham gia'}
            </button>
          )}
        </div>
      )
    }
    const file = parseFileMessage(message.mes)
    if (file) {
      return (
        <a className={styles.fileMessage} href={file.url} target="_blank" rel="noopener noreferrer" download={file.name}>
          <i className="fa-regular fa-file-lines" aria-hidden="true" />
          <span className={styles.fileDetails}>
            <strong>{file.name}</strong>
            <small>{formatFileSize(file.size)} · Mở / tải xuống</small>
          </span>
          <i className="fa-solid fa-circle-arrow-down" aria-hidden="true" />
        </a>
      )
    }
    const video = parseVideoMessage(message.mes)
    if (video) {
      return (
          <video className={styles.messageVideo} src={video.url} controls preload="metadata" playsInline title={video.name}>
            <a href={video.url} target="_blank" rel="noopener noreferrer">Mở video</a>
          </video>
      )
    }
    const blocks = parseRichBlocks(message.mes)
    if (blocks) return <RichText blocks={blocks} />
    const image = parseImageMessage(message.mes)
    if (!image) {
      return (
          <p className={styles.messageText}>
            {message.mes}
          </p>
      )
    }
    return (
        <a className={styles.imageLink} href={image.url} target="_blank" rel="noopener noreferrer" title="Mở ảnh gốc">
          <img className={styles.messageImage} src={image.url} alt={image.name} loading="lazy" referrerPolicy="no-referrer"/>
        </a>
    )
  }
  const online = useOnlineStatus(
      contacts.filter((contact) => contact.type === 0).map((contact) => contact.name),
      selected?.type === 0 ? selected.name : null,
  )
  const selectedOnline = selected?.type === 0 ? online[selected.name] : undefined
  const filteredContacts = contacts.filter((contact) => {
    const matchesKeyword = normalize(contact.name).includes(normalize(keyword.trim()))
    const matchesFilter = conversationFilter === 'all' ||
        (unreadCounts[conversationKey(contact)] ?? 0) > 0
    return matchesKeyword && matchesFilter
  })
  return (
      <>
        <NavBar />
        <div className={`${styles.page} ${selected ? styles.pageChatOpen : ''}`} data-chat-open={selected ? '' : undefined}>
          <aside className={styles.sidebar}>
            <div className={styles.sidebarTop}>
              <h1>Đoạn chat</h1>
              <button type="button" className={styles.iconButton} aria-label="Tải lại hội thoại" disabled={loadingList} onClick={() => void loadContacts()}>
                <i className="fa-solid fa-rotate-right" aria-hidden="true"/>
              </button>
            </div>
            <label className={styles.search}>
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true"/>
              <input type="search" placeholder="Tìm hội thoại" aria-label="Tìm hội thoại" value={keyword} onChange={(event) => setKeyword(event.target.value)}/>
            </label>
            <div className={styles.conversationFilters} role="group" aria-label="Lọc hội thoại">
              <button
                  type="button"
                  className={`${styles.filterButton} ${conversationFilter === 'all' ? styles.filterButtonActive : ''}`}
                  aria-pressed={conversationFilter === 'all'}
                  onClick={() => setConversationFilter('all')}
              >
                Tất cả
              </button>
              <button
                  type="button"
                  className={`${styles.filterButton} ${conversationFilter === 'unread' ? styles.filterButtonActive : ''}`}
                  aria-pressed={conversationFilter === 'unread'}
                  onClick={() => setConversationFilter('unread')}
              >
                Chưa đọc
              </button>
            </div>
            <div className={styles.chatList}>
              {loadingList && (
                  <p className={styles.empty}>
                    Đang tải hội thoại...
                  </p>
              )}
              {kickNotice && (
                  <p className={styles.notice} role="status" onClick={() => setKickNotice(null)}>
                    {kickNotice}
                  </p>
              )}
              {listError && (
                  <p className={styles.error} role="alert">
                    {listError}
                  </p>
              )}
              {!loadingList &&
                  !listError &&
                  filteredContacts.length === 0 && (
                      <p className={styles.empty}>
                        {conversationFilter === 'unread'
                            ? keyword.trim() ? 'Không có hội thoại chưa đọc phù hợp' : 'Không có tin nhắn chưa đọc'
                            : 'Không có hội thoại phù hợp'}
                      </p>
                  )}
              {filteredContacts.map((contact) => {
                const key = conversationKey(contact)
                const unread = unreadCounts[key] ?? 0
                const lastMessage = lastMessages[key]
                const preview = lastMessage
                    ? `${lastMessage.name === currentUser ? 'Bạn: ' : ''}${previewText(lastMessage.mes)}`
                    : contact.type === 1 ? 'Phòng chat' : 'Chat cá nhân'
                const active = selected !== null &&
                    conversationKey(selected) === key
                const isOnline = contact.type === 0 && online[contact.name] === true
                return (
                    <button key={key} type="button" disabled={loadingHistory} className={`${styles.chatItem} ${active ? styles.chatItemActive : ''}`} onClick={() => void openConversation(contact)}>
                  <span className={styles.avatarWrapper}>
                    <UserAvatar
                        className={styles.avatar}
                        username={contact.type === 0 ? contact.name : null}
                        fallback={contact.type === 1 ? <i className="fa-solid fa-users" aria-hidden="true"/> : initials(contact.name)}
                    />
                    {isOnline && <span className={styles.online} title="Đang hoạt động" aria-label="Đang hoạt động"/>}
                  </span>
                      <span className={styles.chatInfo}>
                    <span className={`${styles.name} ${unread > 0 ? styles.unreadName : ''}`}>
                      {contact.name}
                    </span>
                    <span className={styles.lastMessage} title={preview}>
                      {preview}
                    </span>
                  </span>
                      {unread > 0 && (
                          <span className={styles.unreadBadge} aria-label={`${unread} tin nhắn chưa đọc`}>{unread > 99 ? '99+' : unread}</span>
                      )}
                    </button>
                )
              })}
            </div>
          </aside>
          <main className={styles.content}>
            {!selected ? (
                <p className={styles.empty}>Chọn một hội thoại để bắt đầu</p>
            ) : (
                <>
                  <header className={styles.header}>
                    <div className={styles.headerUser}>
                      <button type="button" className={`${styles.iconButton} ${styles.backButton}`} aria-label="Quay lại danh sách" onClick={closeConversation}>
                        <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                      </button>
                  <span className={styles.avatarWrapper}>
                    <UserAvatar
                        className={styles.avatar}
                        username={selected.type === 0 ? selected.name : null}
                        fallback={selected.type === 1 ? <i className="fa-solid fa-users" aria-hidden="true"/> : initials(selected.name)}
                    />
                    {selectedOnline === true && <span className={styles.online} aria-hidden="true"/>}
                  </span>
                      <div className={styles.headerInfo}>
                        <h2>{selected.name}</h2>
                        <span className={selectedOnline === true ? styles.statusOnline : undefined}>
                          {selected.type === 1
                              ? 'Phòng chat'
                              : selectedOnline === undefined
                                  ? 'Chat cá nhân'
                                  : selectedOnline ? 'Đang hoạt động' : 'Không hoạt động'}
                        </span>
                      </div>
                    </div>
                    <div className={styles.headerActions}>
                      {selected.type === 0 && (
                        <button type="button" className={styles.iconButton} aria-label="Gọi audio" disabled={calling} onClick={() => startCall(selected.name)}>
                          <i className="fa-solid fa-phone" aria-hidden="true" />
                        </button>
                      )}
                      <button
                          type="button"
                          className={`${styles.iconButton} ${showInfo ? styles.iconButtonActive : ''}`}
                          aria-label="Thông tin hội thoại"
                          aria-pressed={showInfo}
                          onClick={() => setShowInfo((value) => !value)}
                      >
                        <i className="fa-solid fa-table-columns fa-flip-horizontal" aria-hidden="true"/>
                      </button>
                    </div>
                  </header>
                  {notice && (
                      <p className={styles.notice}>{notice}</p>
                  )}
                  {chatError && (
                      <p className={styles.error} role="alert">{chatError}</p>
                  )}
                  <section className={styles.chatBody}>
                    <div className={styles.messageWrap}>
                    <div ref={messageAreaRef} className={styles.messageArea} aria-busy={loadingHistory} onScroll={handleMessageScroll}>
                      {loadingHistory && (
                          <p className={styles.empty}>
                            Đang tải tin nhắn...
                          </p>
                      )}
                      {!loadingHistory &&
                          !chatError &&
                          messages.length === 0 && (
                              <p className={styles.empty}>Chưa có tin nhắn</p>
                          )}
                      {messages.map((message) => {
                        const event = parseMemberEvent(message.mes)
                        const key = searchMessageKey(message)
                        const isSearchTarget = searchTarget?.key === key

                        const setMessageRef = (element: HTMLDivElement | null) => {
                          if (element) {
                            messageElementsRef.current.set(key, element)
                          } else {
                            messageElementsRef.current.delete(key)
                          }
                        }

                      if (event) {
                        return (
                          <div
                            key={message.localKey}
                            ref={setMessageRef}
                            className={`${styles.systemRow} ${
                                isSearchTarget ? styles.searchSystemMatch : ''
                            }`}
                          >
                            <span>{memberEventText(event, message.name)}</span>
                          </div>
                        )
                      }

                      const reply = parseReply(message.mes)
                      const replyButton = !message.pending && (
                        <button type="button" className={styles.replyButton} aria-label="Trả lời" title="Trả lời" onClick={() => startReply(message)}>
                          <i className="fa-solid fa-reply" aria-hidden="true" />
                        </button>
                      )

                      return (
                        <div
                          key={message.localKey}
                          ref={setMessageRef}
                          className={`${styles.messageRow} ${
                            message.name === currentUser ? styles.mine : ''
                          } ${isSearchTarget || replyTarget === key ? styles.searchMatch : ''}`}
                        >
                        {message.name === currentUser && replyButton}
                        <div className={styles.bubble}>
                            {selected.type === 1 && message.name !== currentUser && (
                            <strong className={styles.sender}>
                              {message.name}
                            </strong>
                          )}
                        {reply && (
                          <button type="button" className={styles.replyQuote} onClick={() => jumpToReply(reply, message.localKey)} title="Xem tin nhắn gốc">
                            <strong>{reply.name}</strong>
                            <span>{reply.text || '[Tin nhắn]'}</span>
                          </button>
                        )}

                        {renderContent(message)}

                        {!parseVideoMessage(message.mes) && (
                          <LinkPreview content={message.mes} />
                        )}

                        <small className={styles.messageMeta}>
                          {message.pending
                            ? 'Chờ xác nhận từ máy chủ'
                            : message.createAt ?? ''}
                        </small>
                      </div>
                      {message.name !== currentUser && replyButton}
                    </div>
                    )
                    })}
                      <div ref={endRef} />
                    </div>
                    {showJump && (
                        <button type="button" className={`${styles.jumpLatest} ${unseenCount > 0 ? styles.jumpLatestNew : ''}`} onClick={scrollToLatest} aria-label="Xuống tin nhắn mới nhất" title="Xuống tin nhắn mới nhất">
                          <i className="fa-solid fa-arrow-down" aria-hidden="true"/>
                          {unseenCount > 0 && <span>{unseenCount > 99 ? '99+' : unseenCount} tin nhắn mới</span>}
                        </button>
                    )}
                    </div>
                    {uploadingImage && <p className={styles.uploadStatus} role="status">Đang tải ảnh lên...</p>}
                    {uploadingVideo && (
                        <p className={styles.uploadStatus} role="status">
                          {videoProgress < 100 ? `Đang tải video lên... ${videoProgress}%` : 'Đã tải lên 100%, Cloudinary đang xử lý video...'}
                        </p>
                    )}
                    {uploadingFile && <p className={styles.uploadStatus} role="status">Đang tải file lên...</p>}
                    <RichMessageInput key={conversationKey(selected)} disabled={loadingHistory} uploading={uploading || uploadingFile} onSend={handleSend} onImageSelected={(file) => void handleImageSelected(file)} onFileSelected={(file) => void handleFileSelected(file)} onVideoSelected={(file) => void handleVideoSelected(file)} reply={replyTo} onCancelReply={() => setReplyTo(null)}/>
                  </section>
                </>
            )}
          </main>
          {selected && showInfo && (
              <ChatInfoPanel
                  suggestions={contacts.filter((contact) => contact.type === 0).map((contact) => contact.name)}
                  key={conversationKey(selected)}
                  contact={selected}
                  messages={messages}
                  online={selectedOnline}
                  onClose={() => setShowInfo(false)}
                  onLeft={() => leaveConversation(selected)}
                  onSearchSelect={showSearchMessage}
                  onKick={(user) => sendMessage(selected, buildKickMessage(user))}
              />
          )}
        </div>
      </>
  )
}
