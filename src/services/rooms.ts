import { request, send } from './socket'
import { requestHistory } from './chatHistory'
import { buildLeaveMessage, parseMemberEvent } from '../utils/groupMessage'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function kickedUsers(data: Record<string, unknown>, owner: string) {
  const list = Array.isArray(data.chatData) ? data.chatData : Array.isArray(data.chatMess) ? data.chatMess : []
  const events = list
    .filter(isRecord)
    .filter((item) => typeof item.mes === 'string' && typeof item.name === 'string')
    .sort((a, b) => Number(a.id ?? 0) - Number(b.id ?? 0))
  const kicked = new Set<string>()
  for (const item of events) {
    const event = parseMemberEvent(item.mes as string)
    if (!event) continue
    const user = event.user.toLowerCase()
    const sender = (item.name as string).toLowerCase()
    if (event.kind === 'kick' && sender === owner.toLowerCase()) kicked.add(user)
    if (event.kind === 'join' && sender === user) kicked.delete(user)
  }
  return kicked
}

export function roomInfo(data: unknown) {
  if (!isRecord(data)) return null
  const owner = typeof data.own === 'string' ? data.own : ''
  const list = Array.isArray(data.userList) ? data.userList : []
  const others = list
    .map((user) => (isRecord(user) && typeof user.name === 'string' ? user.name : ''))
    .filter((name) => name && name !== owner)
  const kicked = kickedUsers(data, owner)
  const serverMembers = owner ? [owner, ...others] : others
  const members = serverMembers.filter((name) => !kicked.has(name.toLowerCase()))
  return { owner, members, serverMembers, kicked: [...kicked] }
}

export type RoomInfo = NonNullable<ReturnType<typeof roomInfo>>

export function hasMember(members: string[], me: string) {
  return members.some((member) => member.toLowerCase() === me.toLowerCase())
}

export function isKicked(info: RoomInfo, me: string) {
  return info.kicked.includes(me.toLowerCase())
}

export async function getRoomInfo(name: string) {
  const res = await requestHistory('GET_ROOM_CHAT_MES', name)
  if (res.status !== 'success') return null
  return roomInfo(res.data)
}

export async function leaveRoom(name: string) {
  const res = await request<unknown>('OUT_ROOM', { name })
  if (res.status !== 'success') throw new Error(res.mes || 'Không rời được nhóm')
}

export async function leaveWithNotice(name: string, me: string) {
  send('SEND_CHAT', { type: 'room', to: name, mes: buildLeaveMessage(me) })
  await new Promise((resolve) => setTimeout(resolve, 300))
  await leaveRoom(name)
}

export function leaveIfKicked(name: string, info: RoomInfo, me: string) {
  if (isKicked(info, me) && hasMember(info.serverMembers, me)) {
    void leaveRoom(name).catch(() => undefined)
    return true
  }
  return false
}

export async function isRoomMember(name: string, me: string) {
  const info = await getRoomInfo(name)
  if (!info) return false
  leaveIfKicked(name, info, me)
  return hasMember(info.members, me)
}
