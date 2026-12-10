import { findSticker } from '../data/stickers'
import { safeLink, type BlockType, type RichBlock, type TextPart } from './richMessage'
import { EMPTY_CHAR } from './editorMarks'

type TextStyle = Omit<TextPart, 'type' | 'text'>

const BLOCK_TAGS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'LI'])

function sameStyle(part: TextPart, style: TextStyle) {
  return Boolean(part.b) === Boolean(style.b) &&
    Boolean(part.i) === Boolean(style.i) &&
    Boolean(part.u) === Boolean(style.u) &&
    Boolean(part.s) === Boolean(style.s) &&
    part.link === style.link
}

function styleOf(element: HTMLElement, style: TextStyle): TextStyle {
  const next = { ...style }
  const tag = element.tagName
  const decoration = `${element.style.textDecorationLine} ${element.style.textDecoration}`
  if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(element.style.fontWeight)) next.b = true
  if (tag === 'I' || tag === 'EM' || element.style.fontStyle === 'italic') next.i = true
  if (tag === 'U' || decoration.includes('underline')) next.u = true
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || decoration.includes('line-through')) next.s = true
  if (tag === 'A') {
    const link = safeLink(element.getAttribute('href') ?? '')
    if (link) next.link = link
  }
  return next
}

function blockTypeOf(tag: string, inherited: BlockType): BlockType {
  if (/^H[1-6]$/.test(tag)) return 'h'
  if (tag === 'BLOCKQUOTE') return 'quote'
  return inherited
}

export function readEditorBlocks(editor: HTMLElement): RichBlock[] {
  const blocks: RichBlock[] = []
  let current: RichBlock | null = null

  function start(type: BlockType) {
    const block: RichBlock = { type, parts: [] }
    blocks.push(block)
    current = block
    return block
  }

  function target(type: BlockType) {
    return current ?? start(type)
  }

  function addText(value: string, style: TextStyle, type: BlockType) {
    const text = value.split(EMPTY_CHAR).join('')
    if (!text) return
    const block = target(type)
    const last = block.parts[block.parts.length - 1]
    if (last?.type === 'text' && sameStyle(last, style)) last.text += text
    else block.parts.push({ type: 'text', text, ...style })
  }

  function walk(node: Node, style: TextStyle, type: BlockType) {
    if (node.nodeType === Node.TEXT_NODE) {
      addText(node.textContent ?? '', style, type)
      return
    }
    if (!(node instanceof HTMLElement)) return
    const id = node.dataset.stickerId
    if (id && findSticker(id)) {
      target(type).parts.push({ type: 'sticker', id })
      return
    }
    const tag = node.tagName
    if (tag === 'BR') {
      const parent = node.parentElement
      if (parent && parent !== editor && parent.childNodes.length === 1) return
      addText('\n', style, type)
      return
    }
    if (tag === 'UL' || tag === 'OL') {
      current = null
      node.childNodes.forEach((child) => walk(child, style, tag === 'UL' ? 'ul' : 'ol'))
      current = null
      return
    }
    if (BLOCK_TAGS.has(tag)) {
      const blockType = blockTypeOf(tag, type)
      const blankLine = node.textContent === '' && !node.querySelector('div, p, ul, ol, li, blockquote, h1, h2, h3, h4, h5, h6, [data-sticker-id]')
      if ((tag === 'DIV' || tag === 'P') && !blankLine) current = null
      else start(blockType)
      node.childNodes.forEach((child) => walk(child, style, blockType))
      current = null
      return
    }
    const nextStyle = styleOf(node, style)
    node.childNodes.forEach((child) => walk(child, nextStyle, type))
  }

  editor.childNodes.forEach((child) => walk(child, {}, 'p'))

  return blocks
    .map((block) => {
      const last = block.parts[block.parts.length - 1]
      if (last?.type === 'text' && last.text.endsWith('\n')) {
        const text = last.text.replace(/\n+$/, '')
        const parts = text ? [...block.parts.slice(0, -1), { ...last, text }] : block.parts.slice(0, -1)
        return { ...block, parts }
      }
      return block
    })
    .filter((block) => block.type === 'p' || block.parts.length > 0)
}
