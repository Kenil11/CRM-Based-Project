import * as Y from 'yjs'
import { yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'

export type ProseMirrorNode = {
  type?: string
  text?: string
  attrs?: Record<string, any>
  marks?: Array<{ type: string; attrs?: Record<string, any> }>
  content?: ProseMirrorNode[]
}

export interface InkStrokeExport {
  id: string
  tool: 'pen' | 'highlighter'
  color: string
  width: number
  points: Array<[number, number, number?]>
}

export interface InkPageExport {
  id: string
  title: string
  template: 'blank' | 'lined' | 'grid' | 'dotted'
  width: number
  height: number
  strokes: InkStrokeExport[]
  text: string
  textHtml: string
}

export function yDocToJSON(ydoc: Y.Doc): ProseMirrorNode {
  try { return yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment('default')) as ProseMirrorNode }
  catch { return { type: 'doc', content: [] } }
}

export function yStateToJSON(state: Uint8Array | Buffer): ProseMirrorNode {
  const ydoc = new Y.Doc()
  Y.applyUpdate(ydoc, new Uint8Array(state))
  return yDocToJSON(ydoc)
}

export function prosemirrorText(node: ProseMirrorNode): string {
  const parts: string[] = []
  const visit = (value: ProseMirrorNode) => {
    if (value.type === 'text' && value.text) parts.push(value.text)
    for (const child of value.content || []) visit(child)
    if (['paragraph', 'heading', 'listItem', 'taskItem', 'blockquote', 'codeBlock', 'tableRow'].includes(value.type || '')) {
      parts.push('\n')
    }
  }
  visit(node)
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

export function extractWhiteboardPages(ydoc: Y.Doc): InkPageExport[] {
  const order = ydoc.getArray<string>('inkPageOrder').toArray()
  const metaMap = ydoc.getMap<Record<string, unknown>>('inkPageMeta')
  const pageIds = order.length ? order : Array.from(metaMap.keys())
  return pageIds.map((pageId, index) => {
    const meta = metaMap.get(pageId) ?? {}
    const rawStrokes = ydoc.getArray<InkStrokeExport>(`inkStrokes:${pageId}`).toArray()
    const strokes = rawStrokes.filter((stroke) => stroke && Array.isArray(stroke.points) && stroke.points.length > 0)
    let textJson: ProseMirrorNode = { type: 'doc', content: [] }
    try {
      textJson = yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment(`pageText:${pageId}`)) as ProseMirrorNode
    } catch { /* ignore empty fragment */ }
    const template = meta.template === 'blank' || meta.template === 'grid' || meta.template === 'dotted' ? meta.template : 'lined'
    return {
      id: pageId,
      title: String(meta.title || `Page ${index + 1}`),
      template,
      width: Number(meta.width || 960),
      height: Number(meta.height || 1240),
      strokes,
      text: prosemirrorText(textJson),
      textHtml: prosemirrorHtml(textJson),
    }
  })
}

export function extractWhiteboardPagesFromState(state: Uint8Array | Buffer): InkPageExport[] {
  const ydoc = new Y.Doc()
  Y.applyUpdate(ydoc, new Uint8Array(state))
  return extractWhiteboardPages(ydoc)
}

export function extractDocumentSearchText(ydoc: Y.Doc): string {
  const baseText = prosemirrorText(yDocToJSON(ydoc))
  const pages = extractWhiteboardPages(ydoc)
  if (!pages.length) return baseText
  const boardParts = pages.map((page) => [page.title, page.text].filter(Boolean).join('\n')).filter(Boolean)
  return [baseText, ...boardParts].filter(Boolean).join('\n\n').trim()
}

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!))

function markedText(node: ProseMirrorNode) {
  let output = escape(node.text || '')
  for (const mark of node.marks || []) {
    if (mark.type === 'bold') output = `<strong>${output}</strong>`
    if (mark.type === 'italic') output = `<em>${output}</em>`
    if (mark.type === 'underline') output = `<u>${output}</u>`
    if (mark.type === 'strike') output = `<s>${output}</s>`
    if (mark.type === 'code') output = `<code>${output}</code>`
    if (mark.type === 'link') output = `<a href="${escape(String(mark.attrs?.href || ''))}">${output}</a>`
    if (mark.type === 'textStyle' && mark.attrs?.color) output = `<span style="color:${escape(String(mark.attrs.color))}">${output}</span>`
    if (mark.type === 'highlight') output = `<mark>${output}</mark>`
  }
  return output
}

export function prosemirrorHtml(node: ProseMirrorNode): string {
  if (node.type === 'text') return markedText(node)
  const children = (node.content || []).map(prosemirrorHtml).join('')
  switch (node.type) {
    case 'doc': return children
    case 'paragraph': return `<p>${children || '<br>'}</p>`
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level || 1)))
      return `<h${level}>${children}</h${level}>`
    }
    case 'bulletList': return `<ul>${children}</ul>`
    case 'orderedList': return `<ol>${children}</ol>`
    case 'listItem': return `<li>${children}</li>`
    case 'taskList': return `<ul data-type="taskList">${children}</ul>`
    case 'taskItem': return `<li data-checked="${Boolean(node.attrs?.checked)}">${children}</li>`
    case 'blockquote': return `<blockquote>${children}</blockquote>`
    case 'codeBlock': return `<pre><code>${children}</code></pre>`
    case 'hardBreak': return '<br>'
    case 'horizontalRule': return '<hr>'
    case 'table': return `<table>${children}</table>`
    case 'tableRow': return `<tr>${children}</tr>`
    case 'tableHeader': return `<th>${children}</th>`
    case 'tableCell': return `<td>${children}</td>`
    case 'image': return `<img src="${escape(String(node.attrs?.src || node.attrs?.secureUrl || ''))}" alt="${escape(String(node.attrs?.alt || ''))}">`
    case 'inkSketch': return '<p><em>[Handwritten ink sketch]</em></p>'
    default: return children
  }
}
