import { request } from './socket'
import { requestHistory } from './chatHistory'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function roomInfo(data: unknown) {
  if (!isRecord(data)) return null
  const owner = typeof data.own === 'string' ? data.own : ''
  const list = Array.isArray(data.userList) ? data.userList : []
  const others = list
    .map((user) => (isRecord(user) && typeof user.name === 'string' ? user.name : ''))
    .filter((name) => name && name !== owner)
  return { owner, members: owner ? [owner, ...others] : others }
}

export function hasMember(members: string[], me: string) {
  return members.some((member) => member.toLowerCase() === me.toLowerCase())
}

export async function getRoomInfo(name: string) {
  const res = await requestHistory('GET_ROOM_CHAT_MES', name)
  if (res.status !== 'success') return null
  return roomInfo(res.data)
}

export async function isRoomMember(name: string, me: string) {
  const info = await getRoomInfo(name)
  return info ? hasMember(info.members, me) : false
}

export async function leaveRoom(name: string) {
  const res = await request<unknown>('OUT_ROOM', { name })
  if (res.status !== 'success') throw new Error(res.mes || 'Không rời được nhóm')
}
