import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { auth } from '../auth/auth'
import { getStatus, on, onStatusChange, sendLive } from '../services/socket'
import { buildCallPackets, decodeCallSdp, readCallSignal, type CallSignal } from '../utils/callSignal'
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

function callLog(event: string, details: object = {}) {
  console.log(`[AudioCall] ${event}`, { time: new Date().toISOString(), ...details })
}

function connectionInfo(pc: RTCPeerConnection) {
  const sdp = pc.localDescription?.sdp ?? ''
  return {
    connection: pc.connectionState,
    iceConnection: pc.iceConnectionState,
    iceGathering: pc.iceGatheringState,
    signaling: pc.signalingState,
    sdpLength: sdp.length,
    candidateCount: (sdp.match(/^a=candidate:/gm) ?? []).length,
  }
}

function errorInfo(error: unknown) {
  return error instanceof Error
    ? { name: error.name, message: error.message }
    : { message: String(error) }
}

async function localSdp(pc: RTCPeerConnection, callId: string) {
  const startedAt = Date.now()
  callLog('ICE wait started', { callId, ...connectionInfo(pc) })
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', check)
        pc.removeEventListener('connectionstatechange', check)
        callLog(error ? 'ICE wait failed' : 'ICE wait finished', {
          callId, elapsedMs: Date.now() - startedAt, ...connectionInfo(pc),
          ...(error ? errorInfo(error) : {}),
        })
        if (error) reject(error)
        else resolve()
      }
      const check = () => {
        if (pc.connectionState === 'closed') finish(new Error('Cuộc gọi đã kết thúc'))
        else if (pc.iceGatheringState === 'complete') finish()
      }
      const timer = setTimeout(() => {
        const info = connectionInfo(pc)
        if (pc.connectionState === 'closed') {
          finish(new Error('Cuộc gọi đã kết thúc'))
        } else if (info.candidateCount > 0) {
          callLog('ICE timeout: using available candidates', { callId, ...info })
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
  callLog('Local SDP result', { callId, ...connectionInfo(pc) })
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
    callLog('Phase changed', { callId: session.id, from: session.phase, to: phase })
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
    callLog('Signal sending', {
      callId: session.id, action, peer: session.peer, socket: getStatus().state,
      sdpLength: sdp?.length ?? 0, packets: packets.length,
      encoding: sdp ? 'base64' : undefined,
    })
    try {
      for (let part = 0; part < packets.length; part++) {
        if (part > 0) await new Promise<void>((resolve) => setTimeout(resolve, 1000))
        if (auth.user !== session.user || (action !== 'end' && !current(session))) {
          throw new Error('Cuộc gọi đã kết thúc')
        }
        const mes = packets[part]
        if (action !== 'end') sendingRef.current = { id: session.id, sentAt: Date.now() }
        sendLive('SEND_CHAT', { type: 'people', to: session.peer, mes })
        callLog('Signal packet written to WebSocket', {
          callId: session.id, action, part: part + 1, total: packets.length,
          characters: mes.length, bytes: new TextEncoder().encode(mes).length,
        })
      }
    } catch (error) {
      callLog('Signal send failed', { callId: session.id, action, ...errorInfo(error) })
      throw error
    }
  }

  function finish(text = '', notify = true) {
    const session = sessionRef.current
    if (session) callLog('Call finishing', {
      callId: session.id, phase: session.phase, reason: text || 'Local end or cleanup', notify,
      ...(session.pc ? connectionInfo(session.pc) : {}),
    })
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
        session.pc.onicecandidate = null
        session.pc.onicecandidateerror = null
        session.pc.onicegatheringstatechange = null
        session.pc.oniceconnectionstatechange = null
        session.pc.onsignalingstatechange = null
        session.pc.close()
      }
      session.stream?.getTracks().forEach((track) => track.stop())
      callLog('Microphone and peer connection released', { callId: session.id })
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
    callLog('Timeout scheduled', { callId: session.id, delayMs: delay, reason: text })
    session.timer = setTimeout(() => {
      callLog('Timeout reached', { callId: session.id, active: current(session), reason: text })
      if (current(session)) finish(text)
    }, delay)
  }

  async function prepare(session: Session) {
    callLog('Microphone requested', {
      callId: session.id, secureContext: window.isSecureContext,
      mediaDevicesAvailable: Boolean(navigator.mediaDevices?.getUserMedia),
    })
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Cần HTTPS hoặc localhost để sử dụng micro')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    callLog('Microphone granted', {
      callId: session.id,
      tracks: stream.getAudioTracks().map((track) => ({ enabled: track.enabled, readyState: track.readyState, muted: track.muted })),
    })
    if (!current(session)) {
      stream.getTracks().forEach((track) => track.stop())
      callLog('Microphone released after cancelled request', { callId: session.id })
      return null
    }
    session.stream = stream
    const pc = new RTCPeerConnection(rtcConfig)
    session.pc = pc
    callLog('Peer connection created', { callId: session.id, iceServers: rtcConfig.iceServers?.map((server) => server.urls) })
    let candidateCount = 0
    pc.onicecandidate = (event) => {
      if (!current(session)) return
      if (event.candidate) {
        candidateCount++
        callLog('ICE candidate found', {
          callId: session.id, count: candidateCount, type: event.candidate.type,
          protocol: event.candidate.protocol, component: event.candidate.component,
        })
      } else {
        callLog('ICE candidate gathering ended', { callId: session.id, count: candidateCount })
      }
    }
    pc.onicecandidateerror = (event) => {
      if (current(session)) callLog('ICE server error', {
        callId: session.id, url: event.url, code: event.errorCode, message: event.errorText,
      })
    }
    pc.onicegatheringstatechange = () => {
      if (current(session)) callLog('ICE gathering state changed', { callId: session.id, ...connectionInfo(pc) })
    }
    pc.oniceconnectionstatechange = () => {
      if (current(session)) callLog('ICE connection state changed', { callId: session.id, ...connectionInfo(pc) })
    }
    pc.onsignalingstatechange = () => {
      if (current(session)) callLog('Signaling state changed', { callId: session.id, ...connectionInfo(pc) })
    }
    stream.getTracks().forEach((track) => pc.addTrack(track, stream))
    pc.ontrack = (event) => {
      if (!current(session) || !audioRef.current) return
      callLog('Remote audio received', { callId: session.id, kind: event.track.kind, readyState: event.track.readyState })
      audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track])
      void audioRef.current.play().then(() => {
        if (current(session)) callLog('Remote audio playing', { callId: session.id })
      }).catch((error: unknown) => {
        callLog('Remote audio playback blocked or failed', { callId: session.id, ...errorInfo(error) })
        if (current(session)) setNeedPlay(true)
      })
    }
    pc.onconnectionstatechange = () => {
      if (!current(session)) return
      callLog('Peer connection state changed', { callId: session.id, ...connectionInfo(pc) })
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
    callLog('Call button pressed', { peer, socket: getStatus().state, busy: Boolean(sessionRef.current) })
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
      callLog('Creating offer', { callId: session.id })
      await pc.setLocalDescription(await pc.createOffer())
      const sdp = await localSdp(pc, session.id)
      if (!current(session)) return
      await signal(session, 'offer', sdp)
      if (!current(session)) return
      update(session, 'calling')
      timeout(session, 45000, 'Người dùng không trả lời')
    } catch (error) {
      callLog('Outgoing call failed', { callId: session.id, ...errorInfo(error) })
      if (current(session)) finish(error instanceof Error ? error.message : 'Không gọi được')
    }
  }

  async function acceptCall() {
    const session = sessionRef.current
    callLog('Accept button pressed', { callId: session?.id, phase: session?.phase })
    if (!session || session.phase !== 'incoming' || !session.offer) return
    update(session, 'connecting')
    timeout(session, 30000, 'Không kết nối được cuộc gọi')
    try {
      const pc = await prepare(session)
      if (!pc || !current(session)) return
      callLog('Applying remote offer', { callId: session.id, sdpLength: session.offer.length })
      if (!/^v=0\r?\n/.test(session.offer)) {
        throw new Error('Cuộc gọi đang giữ dữ liệu cũ. Hãy tải lại trang ở cả hai tài khoản')
      }
      await pc.setRemoteDescription({ type: 'offer', sdp: session.offer })
      if (!current(session)) return
      callLog('Creating answer', { callId: session.id })
      await pc.setLocalDescription(await pc.createAnswer())
      const sdp = await localSdp(pc, session.id)
      if (current(session)) await signal(session, 'answer', sdp)
    } catch (error) {
      callLog('Incoming call failed', { callId: session.id, ...errorInfo(error) })
      if (current(session)) finish(error instanceof Error ? error.message : 'Không nhận được cuộc gọi')
    }
  }

  useEffect(() => {
    callLog('Signaling version', { version: 'base64-verified-v2' })
    const offMessage = on('SEND_CHAT', (response) => {
      if (response.status !== 'success' && sessionRef.current) {
        callLog('SEND_CHAT server error during call', { callId: sessionRef.current.id, status: response.status, message: response.mes })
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
      callLog('Signal received', {
        callId: incoming.id, action: incoming.action, from: data.name, to: data.to,
        type: data.type, sdpLength: incoming.sdp?.length ?? 0,
      })
      if (
        Number(data.type) !== 0 || data.to !== auth.user ||
        typeof data.name !== 'string' || data.name === auth.user || typeof data.mes !== 'string'
      ) {
        callLog('Signal ignored: envelope mismatch', { callId: incoming.id })
        return
      }
      if (incoming.expiresAt <= Date.now() || incoming.expiresAt > Date.now() + 60000) {
        callLog('Signal ignored: expired or invalid time', { callId: incoming.id, remainingMs: incoming.expiresAt - Date.now() })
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
          callLog('Signal packet metadata mismatch', { callId: incoming.id, part: incoming.part })
          buffers.delete(key)
          return
        }
        buffer.parts[incoming.part] = incoming.sdp
        const received = buffer.parts.filter((part) => part !== undefined).length
        callLog('Signal packet received', {
          callId: incoming.id, action: incoming.action, received, total: incoming.total,
        })
        if (received !== incoming.total) return
        incoming = { ...incoming, sdp: buffer.parts.join(''), part: undefined, total: undefined }
        buffers.delete(key)
        callLog('Signal reassembled', { callId: incoming.id, action: incoming.action, sdpLength: incoming.sdp?.length })
      }
      if (incoming.action !== 'end') {
        try {
          incoming = { ...incoming, sdp: decodeCallSdp(incoming) }
          callLog('Remote SDP integrity verified', {
            callId: incoming.id, action: incoming.action, sdpLength: incoming.sdp?.length,
            sdpHash: incoming.sdpHash,
            format: incoming.sdp?.startsWith('v=0') ? 'plain-sdp' : 'invalid',
          })
        } catch (error) {
          callLog('Remote SDP integrity check failed', { callId: incoming.id, ...errorInfo(error) })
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
          callLog('Duplicate offer ignored', { callId: incoming.id })
          return
        }
        seenRef.current.add(incoming.id)
        if (seenRef.current.size > 200) {
          const oldest = seenRef.current.values().next().value
          if (oldest !== undefined) seenRef.current.delete(oldest)
        }
        if (session) {
          callLog('Incoming call rejected: busy', { callId: incoming.id, activeCallId: session.id })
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
        callLog('Signal ignored: session mismatch', { callId: incoming.id, activeCallId: session?.id })
        return
      }
      if (incoming.action === 'end') {
        finish('Người dùng đã từ chối hoặc kết thúc cuộc gọi', false)
      } else if (incoming.action === 'answer' && session.phase === 'calling' && session.pc) {
        update(session, 'connecting')
        timeout(session, 25000, 'Không kết nối được cuộc gọi')
        callLog('Applying remote answer', { callId: session.id })
        void session.pc.setRemoteDescription({ type: 'answer', sdp: incoming.sdp }).then(() => {
          if (current(session)) callLog('Remote answer applied', { callId: session.id })
        }).catch((error: unknown) => {
          callLog('Remote answer failed', { callId: session.id, ...errorInfo(error) })
          if (current(session)) finish('Thông tin kết nối không hợp lệ')
        })
      }
    })
    const offStatus = onStatusChange(() => {
      if (sessionRef.current) callLog('WebSocket state changed', { callId: sessionRef.current.id, state: getStatus().state })
      if (sessionRef.current && getStatus().state !== 'online') finish('Mất kết nối tới máy chủ', false)
    })
    const offRelogin = on('RE_LOGIN', (response) => {
      if (sessionRef.current) callLog('Re-login response', { callId: sessionRef.current.id, status: response.status })
      if (response.status === 'error' && sessionRef.current) finish('Phiên đăng nhập đã hết hạn', false)
    })
    const offLogout = on('LOGOUT', () => {
      if (sessionRef.current) callLog('Logout received', { callId: sessionRef.current.id })
      if (sessionRef.current) finish('', false)
    })
    const offRateLimit = on('RATE_LIMIT', (response) => {
      if (sessionRef.current) callLog('Server rate limit during call', { callId: sessionRef.current.id, message: response.mes })
      if (sessionRef.current && sendingRef.current?.id === sessionRef.current.id && Date.now() - sendingRef.current.sentAt < 5000) {
        finish(response.mes || 'Máy chủ giới hạn gửi tín hiệu. Hãy thử lại sau', false)
      }
    })
    const offSpam = on('BLOCK_SPAM', (response) => {
      if (sessionRef.current) callLog('Server spam block during call', { callId: sessionRef.current.id, message: response.mes })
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
    callLog('Microphone toggled', { callId: sessionRef.current?.id, muted: next })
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
