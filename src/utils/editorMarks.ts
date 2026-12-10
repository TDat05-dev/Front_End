export type Mark = 'bold' | 'italic' | 'underline' | 'strikeThrough'

export const MARKS: Mark[] = ['bold', 'italic', 'underline', 'strikeThrough']

const SELECTORS: Record<Mark, string> = {
  bold: 'b, strong',
  italic: 'i, em',
  underline: 'u',
  strikeThrough: 's, strike, del',
}

const TAGS: Record<Mark, string> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  strikeThrough: 's',
}

export const EMPTY_CHAR = '​'

function markAncestor(editor: HTMLElement, node: Node, mark: Mark) {
  const element = node instanceof Element ? node : node.parentElement
  const found = element?.closest(SELECTORS[mark])
  return found instanceof HTMLElement && found !== editor && editor.contains(found) ? found : null
}

function isEmpty(element: Node) {
  return element.textContent === '' && !(element instanceof Element && element.querySelector('[data-sticker-id], br'))
}

function splitOut(ancestor: HTMLElement, node: Node) {
  const tailRange = document.createRange()
  tailRange.setStartAfter(node)
  tailRange.setEnd(ancestor, ancestor.childNodes.length)
  const tail = tailRange.extractContents()
  const bodyRange = document.createRange()
  bodyRange.setStartBefore(node)
  bodyRange.setEnd(ancestor, ancestor.childNodes.length)
  const body = bodyRange.extractContents()
  const clone = ancestor.cloneNode(false) as HTMLElement
  clone.appendChild(tail)
  ancestor.after(clone)
  ancestor.after(body)
  if (isEmpty(clone)) clone.remove()
  if (isEmpty(ancestor)) ancestor.remove()
}

function unwrapFrom(editor: HTMLElement, node: Node, mark: Mark) {
  let ancestor = markAncestor(editor, node, mark)
  while (ancestor) {
    splitOut(ancestor, node)
    ancestor = markAncestor(editor, node, mark)
  }
}

function wrap(node: Node, mark: Mark) {
  const element = document.createElement(TAGS[mark])
  node.parentNode?.insertBefore(element, node)
  element.appendChild(node)
}

export function marksAt(editor: HTMLElement, node: Node | null) {
  const result: Partial<Record<Mark, boolean>> = {}
  if (!node || !editor.contains(node)) return result
  for (const mark of MARKS) result[mark] = Boolean(markAncestor(editor, node, mark))
  return result
}

function selectedTextNodes(editor: HTMLElement, range: Range) {
  let { startContainer, startOffset, endContainer, endOffset } = range
  if (endContainer instanceof Text && endOffset > 0 && endOffset < endContainer.length) {
    endContainer.splitText(endOffset)
  }
  if (startContainer instanceof Text && startOffset > 0 && startOffset < startContainer.length) {
    const rest = startContainer.splitText(startOffset)
    if (endContainer === startContainer) {
      endContainer = rest
      endOffset -= startOffset
    }
    startContainer = rest
    startOffset = 0
  }
  const bounds = document.createRange()
  bounds.setStart(startContainer, startOffset)
  bounds.setEnd(endContainer, endOffset)
  const nodes: Text[] = []
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (!text.length || !bounds.intersectsNode(text)) continue
    if (text === startContainer && startOffset >= text.length) continue
    if (text === endContainer && endOffset === 0) continue
    nodes.push(text)
  }
  return nodes
}

function placeCaret(node: Text, offset: number) {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

export function toggleMark(editor: HTMLElement, mark: Mark, mode: 'toggle' | 'remove' = 'toggle') {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return

  if (range.collapsed) {
    let holder: Text
    const container = range.startContainer
    if (container instanceof Text && container.data === EMPTY_CHAR) {
      holder = container
    } else {
      holder = document.createTextNode(EMPTY_CHAR)
      range.insertNode(holder)
    }
    if (markAncestor(editor, holder, mark)) unwrapFrom(editor, holder, mark)
    else if (mode === 'toggle') wrap(holder, mark)
    placeCaret(holder, holder.length)
    return
  }

  const nodes = selectedTextNodes(editor, range)
  if (nodes.length === 0) return
  const allMarked = nodes.every((node) => markAncestor(editor, node, mark))
  if (allMarked || mode === 'remove') {
    nodes.forEach((node) => unwrapFrom(editor, node, mark))
  } else {
    nodes.forEach((node) => {
      if (!markAncestor(editor, node, mark)) wrap(node, mark)
    })
  }
  const next = document.createRange()
  next.setStart(nodes[0], 0)
  const last = nodes[nodes.length - 1]
  next.setEnd(last, last.length)
  selection.removeAllRanges()
  selection.addRange(next)
}

export function cleanEmptyChars(editor: HTMLElement) {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (text.length > 1 && text.data.includes(EMPTY_CHAR)) nodes.push(text)
  }
  for (const text of nodes) {
    const caret = range && range.collapsed && range.startContainer === text ? range.startOffset : null
    const removed = caret === null ? 0 : text.data.slice(0, caret).split(EMPTY_CHAR).length - 1
    text.data = text.data.split(EMPTY_CHAR).join('')
    if (caret !== null) placeCaret(text, caret - removed)
  }
}
