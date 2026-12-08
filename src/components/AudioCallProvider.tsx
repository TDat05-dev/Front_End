import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { auth } from '../auth/auth'
import { getStatus, on, onStatusChange, sendLive } from '../services/socket'
import { readCallSignal, type CallSignal } from '../utils/callSignal'
import styles from '../assets/css/AudioCall.module.scss'

type Phase = 'preparing' | 'incoming' | 'calling' | 'connecting' | 'connected'
type Session = {
  id: string
  user: string
  peer: string
  phase: Phase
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
      const timer = setTimeout(() => finish(new Error('Không thu thập được thông tin kết nối')), 12000)
      pc.addEventListener('icegatheringstatechange', check)
      pc.addEventListener('connectionstatechange', check)
      check()
    })
  }
  const sdp = pc.localDescription?.sdp
  if (!sdp) throw new Error('Không tạo được thông tin cuộc gọi')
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

  function signal(session: Session, action: CallSignal['action'], sdp?: string) {
    if (auth.user !== session.user) throw new Error('Phiên đăng nhập đã thay đổi')
    const data: CallSignal = {
      app: 'loza', kind: 'audio-call', id: session.id,
      action, expiresAt: Date.now() + 45000, sdp,
    }
    sendLive('SEND_CHAT', { type: 'people', to: session.peer, mes: JSON.stringify(data) })
  }

  function finish(text = '', notify = true) {
    const session = sessionRef.current
    sessionRef.current = null
    if (session) {
      clearTimeout(session.timer)
      if (notify) {
        try { signal(session, 'end') } catch {}
      }
      if (session.pc) {
        session.pc.ontrack = null
        session.pc.onconnectionstatechange = null
        session.pc.close()
      }
      session.stream?.getTracks().forEach((track) => track.stop())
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
    const session: Session = { id: crypto.randomUUID(), user: auth.user, peer, phase: 'preparing' }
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
      signal(session, 'offer', sdp)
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
      await pc.setRemoteDescription({ type: 'offer', sdp: session.offer })
      if (!current(session)) return
      await pc.setLocalDescription(await pc.createAnswer())
      const sdp = await localSdp(pc)
      if (current(session)) signal(session, 'answer', sdp)
    } catch (error) {
      if (current(session)) finish(error instanceof Error ? error.message : 'Không nhận được cuộc gọi')
    }
  }

  useEffect(() => {
    const offMessage = on('SEND_CHAT', (response) => {
      if (response.status !== 'success' || !auth.user) return
      const value = response.data
      if (typeof value !== 'object' || value === null) return
      const data = value as Record<string, unknown>
      if (
        Number(data.type) !== 0 || data.to !== auth.user ||
        typeof data.name !== 'string' || data.name === auth.user || typeof data.mes !== 'string'
      ) return
      const incoming = readCallSignal(data.mes)
      if (!incoming || incoming.expiresAt <= Date.now() || incoming.expiresAt > Date.now() + 60000) return
      const session = sessionRef.current
      if (incoming.action === 'offer') {
        if (seenRef.current.has(incoming.id)) return
        seenRef.current.add(incoming.id)
        if (seenRef.current.size > 200) {
          const oldest = seenRef.current.values().next().value
          if (oldest !== undefined) seenRef.current.delete(oldest)
        }
        if (session) {
          try {
            signal({ id: incoming.id, user: auth.user, peer: data.name, phase: 'incoming' }, 'end')
          } catch {}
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
      if (!session || incoming.id !== session.id || data.name !== session.peer || !current(session)) return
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
    const beforeUnload = () => finish()
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      offMessage()
      offStatus()
      offRelogin()
      offLogout()
      window.removeEventListener('beforeunload', beforeUnload)
      finish()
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
    calling: 'Đang gọi...', connecting: 'Đang kết nối...',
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
              <h3>{view.peer}</h3>
              <p role="status">{labels[view.phase]}</p>
              <div className={styles.actions}>
                {view.phase === 'incoming' && <button type="button" onClick={() => void acceptCall()}>Chấp nhận</button>}
                {view.phase === 'connected' && <button type="button" onClick={toggleMicrophone}>{muted ? 'Bật micro' : 'Tắt micro'}</button>}
                {needPlay && (
                  <button type="button" onClick={() => {
                    void audioRef.current?.play().then(() => setNeedPlay(false)).catch(() => setNeedPlay(true))
                  }}>Bật âm thanh</button>
                )}
                <button type="button" className={styles.end} onClick={() => finish()}>
                  {view.phase === 'incoming' ? 'Từ chối' : 'Kết thúc'}
                </button>
              </div>
            </>
          ) : (
            <>
              <p role="status">{message}</p>
              <button type="button" onClick={() => setMessage('')}>Đóng</button>
            </>
          )}
        </section>
      )}
    </CallContext.Provider>
  )
}
