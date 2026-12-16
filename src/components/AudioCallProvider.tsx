import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import UserAvatar from './UserAvatar'
import DisplayName from './DisplayName'
import { auth } from '../auth/auth'
import { getStatus, on, onStatusChange, sendLive } from '../services/socket'
import { saveCallHistory } from '../services/callHistory'
import { buildCallPackets, decodeCallSdp, readCallSignal, type CallSignal } from '../utils/callSignal'
import styles from '../assets/css/AudioCall.module.scss'

type Phase = 'preparing' | 'incoming' | 'calling' | 'connecting' | 'connected'
type Session = {
  id: string
  user: string
  peer: string
  phase: Phase
  caller?: boolean
  offered?: boolean
  connectedAt?: number
  offer?: string
  pc?: RTCPeerConnection
  stream?: MediaStream
  timer?: ReturnType<typeof setTimeout>
}
type CallView = { peer: string; phase: Phase }
type CallContextValue = { busy: boolean; startCall: (username: string) => void }

const CallContext = createContext<CallContextValue | null>(null)

const rtcConfig: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
}

async function localSdp(pc: RTCPeerConnection) {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', check)
        pc.removeEventListener('connectionstatechange', check)
        if (error) reject(error)
        else resolve()
      }
      const check = () => {
        if (pc.connectionState === 'closed') finish(new Error('Cuộc gọi đã kết thúc'))
        else if (pc.iceGatheringState === 'complete') finish()
      }
      const timer = setTimeout(() => {
        if (pc.connectionState === 'closed') {
          finish(new Error('Cuộc gọi đã kết thúc'))
        } else if (/^a=candidate:/m.test(pc.localDescription?.sdp ?? '')) {
          finish()
        } else {
          finish(new Error('Không thu thập được thông tin kết nối'))
        }
      }, 12000)
      pc.addEventListener('icegatheringstatechange', check)
      pc.addEventListener('connectionstatechange', check)
      check()
    })
  }
  const sdp = pc.localDescription?.sdp
  if (pc.connectionState === 'closed') throw new Error('Cuộc gọi đã kết thúc')
  if (!sdp) throw new Error('Không tạo được thông tin cuộc gọi')
  if (!/^a=candidate:/m.test(sdp)) throw new Error('Không thu thập được thông tin kết nối')
  return sdp
}

export function useAudioCall() {
  const context = useContext(CallContext)
  if (!context) throw new Error('Thiếu AudioCallProvider')
  return context
}

export default function AudioCallProvider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const sessionRef = useRef<Session | null>(null)
  const seenRef = useRef(new Set<string>())
  const packetsRef = useRef(new Map<string, { expiresAt: number; signature: string; parts: (string | undefined)[] }>())
  const sendingRef = useRef<{ id: string; sentAt: number } | null>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const [view, setView] = useState<CallView | null>(null)
  const [message, setMessage] = useState('')
  const [muted, setMuted] = useState(false)
  const [needPlay, setNeedPlay] = useState(false)
  const [seconds, setSeconds] = useState(0)

  function current(session: Session) {
    return sessionRef.current === session && auth.user === session.user
  }

  function update(session: Session, phase: Phase) {
    if (!current(session)) return
    session.phase = phase
    setView({ peer: session.peer, phase })
  }

  async function signal(session: Session, action: CallSignal['action'], sdp?: string) {
    if (auth.user !== session.user) throw new Error('Phiên đăng nhập đã thay đổi')
    const data: CallSignal = {
      app: 'loza', kind: 'audio-call', id: session.id,
      action, expiresAt: Date.now() + 45000, sdp,
    }
    const packets = buildCallPackets(data)
    for (let part = 0; part < packets.length; part++) {
      if (part > 0) await new Promise<void>((resolve) => setTimeout(resolve, 1000))
      if (auth.user !== session.user || (action !== 'end' && !current(session))) {
        throw new Error('Cuộc gọi đã kết thúc')
      }
      const mes = packets[part]
      if (action !== 'end') sendingRef.current = { id: session.id, sentAt: Date.now() }
      sendLive('SEND_CHAT', { type: 'people', to: session.peer, mes })
      if (action === 'offer' && part === packets.length - 1) session.offered = true
    }
  }

  function finish(text = '', notify = true) {
    const session = sessionRef.current
    sessionRef.current = null
    sendingRef.current = null
    if (session) {
      seenRef.current.add(session.id)
      clearTimeout(session.timer)
      if (notify) {
        void signal(session, 'end').catch(() => {})
      }
      if (session.pc) {
        session.pc.ontrack = null
        session.pc.onconnectionstatechange = null
        session.pc.close()
      }
      session.stream?.getTracks().forEach((track) => track.stop())
      if (session.caller && session.offered && auth.user === session.user) {
        void saveCallHistory(session.peer, {
          callId: session.id,
          status: session.connectedAt !== undefined ? 'ended' : 'unanswered',
          duration: session.connectedAt !== undefined ? Math.max(0, Math.floor((Date.now() - session.connectedAt) / 1000)) : 0,
        }).catch(() => {
          if (auth.user === session.user && !sessionRef.current) setMessage('Chưa lưu được thông tin cuộc gọi')
        })
      }
    }
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.srcObject = null
    }
    setView(null)
    setMuted(false)
    setNeedPlay(false)
    setSeconds(0)
    setMessage(text)
  }

  function timeout(session: Session, delay: number, text: string) {
    clearTimeout(session.timer)
    session.timer = setTimeout(() => {
      if (current(session)) finish(text)
    }, delay)
  }

  async function prepare(session: Session) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Cần HTTPS hoặc localhost để sử dụng micro')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    if (!current(session)) {
      stream.getTracks().forEach((track) => track.stop())
      return null
    }
    session.stream = stream
    const pc = new RTCPeerConnection(rtcConfig)
    session.pc = pc
    stream.getTracks().forEach((track) => pc.addTrack(track, stream))
    pc.ontrack = (event) => {
      if (!current(session) || !audioRef.current) return
      audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track])
      void audioRef.current.play().catch(() => {
        if (current(session)) setNeedPlay(true)
      })
    }
    pc.onconnectionstatechange = () => {
      if (!current(session)) return
      if (pc.connectionState === 'connected') {
        session.connectedAt ??= Date.now()
        clearTimeout(session.timer)
        update(session, 'connected')
      } else if (pc.connectionState === 'failed') {
        finish('Không kết nối được cuộc gọi. Hãy thử lại')
      } else if (pc.connectionState === 'disconnected') {
        timeout(session, 10000, 'Cuộc gọi bị mất kết nối')
      }
    }
    return pc
  }

  async function startCall(peer: string) {
    if (sessionRef.current) return
    if (!auth.user || peer === auth.user) {
      setMessage('Không thể gọi tài khoản này')
      return
    }
    if (getStatus().state !== 'online') {
      setMessage('Chưa kết nối tới máy chủ')
      return
    }
    const session: Session = { id: crypto.randomUUID(), user: auth.user, peer, phase: 'preparing', caller: true }
    sessionRef.current = session
    setMessage('')
    update(session, 'preparing')
    timeout(session, 45000, 'Hết thời gian chuẩn bị cuộc gọi')
    try {
      const pc = await prepare(session)
      if (!pc || !current(session)) return
      await pc.setLocalDescription(await pc.createOffer())
      const sdp = await localSdp(pc)
      if (!current(session)) return
      await signal(session, 'offer', sdp)
      if (!current(session)) return
      update(session, 'calling')
      timeout(session, 45000, 'Người dùng không trả lời')
    } catch (error) {
      if (current(session)) finish(error instanceof Error ? error.message : 'Không gọi được')
    }
  }

  async function acceptCall() {
    const session = sessionRef.current
    if (!session || session.phase !== 'incoming' || !session.offer) return
    update(session, 'connecting')
    timeout(session, 30000, 'Không kết nối được cuộc gọi')
    try {
      const pc = await prepare(session)
      if (!pc || !current(session)) return
      if (!/^v=0\r?\n/.test(session.offer)) {
        throw new Error('Cuộc gọi đang giữ dữ liệu cũ. Hãy tải lại trang ở cả hai tài khoản')
      }
      await pc.setRemoteDescription({ type: 'offer', sdp: session.offer })
      if (!current(session)) return
      await pc.setLocalDescription(await pc.createAnswer())
      const sdp = await localSdp(pc)
      if (current(session)) await signal(session, 'answer', sdp)
    } catch (error) {
      if (current(session)) finish(error instanceof Error ? error.message : 'Không nhận được cuộc gọi')
    }
  }

  useEffect(() => {
    const offMessage = on('SEND_CHAT', (response) => {
      if (response.status !== 'success' && sessionRef.current) {
        const sending = sendingRef.current
        if (sending?.id === sessionRef.current.id && Date.now() - sending.sentAt < 5000) {
          finish(response.mes || 'Máy chủ từ chối tín hiệu cuộc gọi', false)
        }
      }
      if (response.status !== 'success' || !auth.user) return
      const value = response.data
      if (typeof value !== 'object' || value === null) return
      const data = value as Record<string, unknown>
      let incoming = typeof data.mes === 'string' ? readCallSignal(data.mes) : null
      if (!incoming) return
      if (
        Number(data.type) !== 0 || data.to !== auth.user ||
        typeof data.name !== 'string' || data.name === auth.user || typeof data.mes !== 'string'
      ) {
        return
      }
      if (incoming.expiresAt <= Date.now() || incoming.expiresAt > Date.now() + 60000) {
        return
      }
      const buffers = packetsRef.current
      for (const [key, buffer] of buffers) {
        if (buffer.expiresAt <= Date.now()) buffers.delete(key)
      }
      if (incoming.action === 'offer' && seenRef.current.has(incoming.id)) return
      if (incoming.part !== undefined && incoming.total !== undefined) {
        const key = JSON.stringify([auth.user, data.name, incoming.id, incoming.action])
        const signature = JSON.stringify([incoming.encoding, incoming.sdpLength, incoming.sdpHash])
        let buffer = buffers.get(key)
        if (!buffer) {
          if (buffers.size >= 32) return
          buffer = { expiresAt: incoming.expiresAt, signature, parts: Array.from({ length: incoming.total }) }
          buffers.set(key, buffer)
        }
        if (buffer.parts.length !== incoming.total || buffer.expiresAt !== incoming.expiresAt) return
        if (buffer.signature !== signature) {
          buffers.delete(key)
          return
        }
        buffer.parts[incoming.part] = incoming.sdp
        const received = buffer.parts.filter((part) => part !== undefined).length
        if (received !== incoming.total) return
        incoming = { ...incoming, sdp: buffer.parts.join(''), part: undefined, total: undefined }
        buffers.delete(key)
      }
      if (incoming.action !== 'end') {
        try {
          incoming = { ...incoming, sdp: decodeCallSdp(incoming) }
        } catch (error) {
          const text = error instanceof Error ? error.message : 'Dữ liệu cuộc gọi không hợp lệ'
          if (sessionRef.current?.id === incoming.id && sessionRef.current.peer === data.name) finish(text)
          else if (!sessionRef.current) {
            setMessage(text)
            void signal({ id: incoming.id, user: auth.user, peer: data.name, phase: 'incoming' }, 'end').catch(() => {})
          }
          return
        }
      }
      if (incoming.action === 'end') {
        seenRef.current.add(incoming.id)
        for (const [key] of buffers) {
          const identity = JSON.parse(key) as string[]
          if (identity[1] === data.name && identity[2] === incoming.id) buffers.delete(key)
        }
      }
      const session = sessionRef.current
      if (incoming.action === 'offer') {
        if (seenRef.current.has(incoming.id)) {
          return
        }
        seenRef.current.add(incoming.id)
        if (seenRef.current.size > 200) {
          const oldest = seenRef.current.values().next().value
          if (oldest !== undefined) seenRef.current.delete(oldest)
        }
        if (session) {
          void signal({ id: incoming.id, user: auth.user, peer: data.name, phase: 'incoming' }, 'end').catch(() => {})
          return
        }
        const next: Session = {
          id: incoming.id, user: auth.user, peer: data.name,
          phase: 'incoming', offer: incoming.sdp,
        }
        sessionRef.current = next
        setMessage('')
        update(next, 'incoming')
        timeout(next, incoming.expiresAt - Date.now(), 'Cuộc gọi nhỡ')
        return
      }
      if (!session || incoming.id !== session.id || data.name !== session.peer || !current(session)) {
        return
      }
      if (incoming.action === 'end') {
        finish('Người dùng đã từ chối hoặc kết thúc cuộc gọi', false)
      } else if (incoming.action === 'answer' && session.phase === 'calling' && session.pc) {
        update(session, 'connecting')
        timeout(session, 25000, 'Không kết nối được cuộc gọi')
        void session.pc.setRemoteDescription({ type: 'answer', sdp: incoming.sdp }).catch(() => {
          if (current(session)) finish('Thông tin kết nối không hợp lệ')
        })
      }
    })
    const offStatus = onStatusChange(() => {
      if (sessionRef.current && getStatus().state !== 'online') finish('Mất kết nối tới máy chủ', false)
    })
    const offRelogin = on('RE_LOGIN', (response) => {
      if (response.status === 'error' && sessionRef.current) finish('Phiên đăng nhập đã hết hạn', false)
    })
    const offLogout = on('LOGOUT', () => {
      if (sessionRef.current) finish('', false)
    })
    const offRateLimit = on('RATE_LIMIT', (response) => {
      if (sessionRef.current && sendingRef.current?.id === sessionRef.current.id && Date.now() - sendingRef.current.sentAt < 5000) {
        finish(response.mes || 'Máy chủ giới hạn gửi tín hiệu. Hãy thử lại sau', false)
      }
    })
    const offSpam = on('BLOCK_SPAM', (response) => {
      if (sessionRef.current && sendingRef.current?.id === sessionRef.current.id && Date.now() - sendingRef.current.sentAt < 5000) {
        finish(response.mes || 'Máy chủ tạm chặn gửi tín hiệu. Hãy thử lại sau', false)
      }
    })
    const beforeUnload = () => finish()
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      offMessage()
      offStatus()
      offRelogin()
      offLogout()
      offRateLimit()
      offSpam()
      window.removeEventListener('beforeunload', beforeUnload)
      finish()
      packetsRef.current.clear()
    }
  }, [])

  useEffect(() => {
    if (location.pathname === '/login' || location.pathname === '/register') finish()
  }, [location.pathname])

  useEffect(() => {
    if (view?.phase !== 'connected') return
    const startedAt = Date.now()
    setSeconds(0)
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [view?.phase])

  function toggleMicrophone() {
    const stream = sessionRef.current?.stream
    if (!stream) return
    const next = !muted
    stream.getAudioTracks().forEach((track) => { track.enabled = !next })
    setMuted(next)
  }

  const labels: Record<Phase, string> = {
    preparing: 'Đang chuẩn bị micro...', incoming: 'Cuộc gọi audio đến',
    calling: 'Đang chờ phản hồi...', connecting: 'Đang kết nối...',
    connected: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  }

  return (
    <CallContext.Provider value={{ busy: view !== null, startCall: (username) => { void startCall(username) } }}>
      {children}
      <audio ref={audioRef} autoPlay />
      {(view || message) && (
        <section className={styles.panel} role="dialog" aria-label="Cuộc gọi audio">
          {view ? (
            <>
              <UserAvatar
                username={view.peer}
                className={styles.avatar}
                fallback={view.peer.slice(0, 2).toUpperCase()}
              />
              <h3><DisplayName username={view.peer} /></h3>
              <p className={`${styles.status} ${view.phase === 'connected' ? styles.connected : ''}`} role="status">{labels[view.phase]}</p>
              <div className={styles.actions}>
                {view.phase === 'incoming' && (
                  <button type="button" className={`${styles.control} ${styles.accept}`} title="Chấp nhận" aria-label="Chấp nhận cuộc gọi" onClick={() => void acceptCall()}>
                    <i className="fa-solid fa-phone" aria-hidden="true" />
                  </button>
                )}
                {view.phase === 'connected' && (
                  <button type="button" className={`${styles.control} ${muted ? styles.muted : styles.secondary}`} title={muted ? 'Bật micro' : 'Tắt micro'} aria-label={muted ? 'Bật micro' : 'Tắt micro'} aria-pressed={muted} onClick={toggleMicrophone}>
                    <i className={`fa-solid ${muted ? 'fa-microphone-slash' : 'fa-microphone'}`} aria-hidden="true" />
                  </button>
                )}
                {needPlay && (
                  <button type="button" className={`${styles.control} ${styles.secondary}`} title="Bật âm thanh" aria-label="Bật âm thanh cuộc gọi" onClick={() => {
                    void audioRef.current?.play().then(() => setNeedPlay(false)).catch(() => setNeedPlay(true))
                  }}>
                    <i className="fa-solid fa-volume-high" aria-hidden="true" />
                  </button>
                )}
                <button type="button" className={`${styles.control} ${styles.end}`} title={view.phase === 'incoming' ? 'Từ chối' : 'Kết thúc'} aria-label={view.phase === 'incoming' ? 'Từ chối cuộc gọi' : 'Kết thúc cuộc gọi'} onClick={() => finish()}>
                  <i className="fa-solid fa-phone-slash" aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <>
              <i className={`fa-solid fa-circle-info ${styles.noticeIcon}`} aria-hidden="true" />
              <p className={styles.status} role="status">{message}</p>
              <div className={styles.actions}>
                <button type="button" className={`${styles.control} ${styles.secondary}`} title="Đóng" aria-label="Đóng thông báo cuộc gọi" onClick={() => setMessage('')}>
                  <i className="fa-solid fa-xmark" aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </CallContext.Provider>
  )
}
