export type TextPart = {
  type: 'text'
  text: string
  b?: boolean
  i?: boolean
  u?: boolean
  s?: boolean
  link?: string
}

export type MessagePart = TextPart | { type: 'sticker'; id: string }

export type BlockType = 'p' | 'h' | 'quote' | 'ul' | 'ol'

export type RichBlock = { type: BlockType; parts: MessagePart[] }

export type ReplyInfo = { name: string; text: string; id?: number; time?: string }

const BLOCK_TYPES: BlockType[] = ['p', 'h', 'quote', 'ul', 'ol']

export function safeLink(value: string) {
  const text = value.trim()
  if (!text) return null
  const withProtocol = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(withProtocol)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function isFormatted(part: MessagePart) {
  return part.type === 'text' && Boolean(part.b || part.i || part.u || part.s || part.link)
}

function blockText(block: RichBlock) {
  return block.parts.map((part) => (part.type === 'text' ? part.text : ' ')).join('')
}

export function hasContent(blocks: RichBlock[]) {
  return blocks.some((block) => block.parts.some((part) => part.type === 'sticker' || part.text.trim().length > 0))
}

export function flattenBlocks(blocks: RichBlock[]): MessagePart[] {
  const parts: MessagePart[] = []
  blocks.forEach((block, index) => {
    if (index > 0) parts.push({ type: 'text', text: '\n' })
    parts.push(...block.parts)
  })
  return parts
}

export function buildRichMessage(blocks: RichBlock[], reply?: ReplyInfo | null) {
  const first = blocks.findIndex((block) => blockText(block).trim() || block.parts.some((part) => part.type === 'sticker'))
  let last = blocks.length - 1
  while (last > first && !blockText(blocks[last]).trim() && !blocks[last].parts.some((part) => part.type === 'sticker')) last--
  const trimmed = first < 0 ? [] : blocks.slice(first, last + 1)
  if (reply) return JSON.stringify({ app: 'loza', version: 2, kind: 'rich', reply, blocks: trimmed })
  const plain = trimmed.every((block) => block.type === 'p' && !block.parts.some(isFormatted))
  if (plain) {
    const parts = flattenBlocks(trimmed)
    if (parts.every((part) => part.type === 'text')) {
      return parts.map((part) => (part.type === 'text' ? part.text : '')).join('').trim()
    }
    return JSON.stringify({ app: 'loza', version: 1, kind: 'rich', parts })
  }
  return JSON.stringify({ app: 'loza', version: 2, kind: 'rich', blocks: trimmed })
}

function readPart(item: unknown): MessagePart | null {
  if (typeof item !== 'object' || item === null) return null
  const part = item as Record<string, unknown>
  if (part.type === 'sticker' && typeof part.id === 'string') return { type: 'sticker', id: part.id }
  if (part.type !== 'text' || typeof part.text !== 'string') return null
  const text: TextPart = { type: 'text', text: part.text }
  if (part.b === true) text.b = true
  if (part.i === true) text.i = true
  if (part.u === true) text.u = true
  if (part.s === true) text.s = true
  if (typeof part.link === 'string') {
    const link = safeLink(part.link)
    if (link) text.link = link
  }
  return text
}

function readParts(list: unknown): MessagePart[] | null {
  if (!Array.isArray(list)) return null
  const parts: MessagePart[] = []
  for (const item of list) {
    const part = readPart(item)
    if (!part) return null
    parts.push(part)
  }
  return parts
}

export function parseRichBlocks(content: string): RichBlock[] | null {
  if (!content.startsWith('{')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.app !== 'loza' || data.kind !== 'rich') return null
    if (data.version === 1) {
      const parts = readParts(data.parts)
      return parts ? [{ type: 'p', parts }] : null
    }
    if (data.version !== 2 || !Array.isArray(data.blocks)) return null
    const blocks: RichBlock[] = []
    for (const item of data.blocks) {
      if (typeof item !== 'object' || item === null) return null
      const block = item as Record<string, unknown>
      const type = BLOCK_TYPES.find((name) => name === block.type)
      const parts = readParts(block.parts)
      if (!type || !parts) return null
      blocks.push({ type, parts })
    }
    return blocks
  } catch {
    return null
  }
}

export function parseReply(content: string): ReplyInfo | null {
  if (!content.startsWith('{') || !content.includes('"reply"')) return null
  try {
    const value: unknown = JSON.parse(content)
    if (typeof value !== 'object' || value === null) return null
    const data = value as Record<string, unknown>
    if (data.app !== 'loza' || data.kind !== 'rich' || typeof data.reply !== 'object' || data.reply === null) return null
    const reply = data.reply as Record<string, unknown>
    if (typeof reply.name !== 'string' || typeof reply.text !== 'string') return null
    const result: ReplyInfo = { name: reply.name, text: reply.text.slice(0, 200) }
    if (typeof reply.id === 'number') result.id = reply.id
    if (typeof reply.time === 'string') result.time = reply.time
    return result
  } catch {
    return null
  }
}

export function parseRichMessage(content: string): MessagePart[] | null {
  const blocks = parseRichBlocks(content)
  return blocks ? flattenBlocks(blocks) : null
}
