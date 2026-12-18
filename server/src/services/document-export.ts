import { PassThrough } from 'node:stream'
import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import PDFDocument from 'pdfkit'
import { prosemirrorText, type InkPageExport, type InkStrokeExport, type ProseMirrorNode } from './document-content.js'

export type ExportFormat = 'docx' | 'pdf'
export type ExportPageSize = 'a4' | 'letter'

interface ExportImage {
  data: Buffer
  type: 'jpg' | 'png' | 'gif'
  width: number
  height: number
  alt: string
}

const headingLevels = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
]

const alignments: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
}

function inlineChildren(node: ProseMirrorNode): Array<TextRun | ExternalHyperlink> {
  const children: Array<TextRun | ExternalHyperlink> = []

  const visit = (value: ProseMirrorNode) => {
    if (value.type === 'text') {
      const marks = value.marks ?? []
      const textStyle = marks.find((mark) => mark.type === 'textStyle')?.attrs ?? {}
      const sizeValue = String(textStyle.fontSize ?? '').match(/[\d.]+/)?.[0]
      const run = new TextRun({
        text: value.text ?? '',
        bold: marks.some((mark) => mark.type === 'bold'),
        italics: marks.some((mark) => mark.type === 'italic'),
        strike: marks.some((mark) => mark.type === 'strike'),
        underline: marks.some((mark) => mark.type === 'underline') ? {} : undefined,
        color: textStyle.color ? String(textStyle.color).replace('#', '') : undefined,
        font: textStyle.fontFamily || undefined,
        size: sizeValue ? Math.round(Number(sizeValue) * 1.5) : undefined,
      })
      const link = marks.find((mark) => mark.type === 'link')?.attrs?.href
      children.push(link ? new ExternalHyperlink({ link: String(link), children: [run] }) : run)
    }
    for (const child of value.content ?? []) visit(child)
  }

  visit(node)
  return children.length ? children : [new TextRun('')]
}

function imageSource(node: ProseMirrorNode) {
  return String(node.attrs?.src ?? node.attrs?.secureUrl ?? '')
}

async function fetchExportImage(node: ProseMirrorNode): Promise<[string, ExportImage] | null> {
  const source = imageSource(node)
  try {
    const url = new URL(source)
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return null

    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) return null

    const contentLength = Number(response.headers.get('content-length') ?? 0)
    if (contentLength > 10_485_760) return null

    const mime = response.headers.get('content-type')?.split(';')[0]
    const type = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/gif' ? 'gif' : null
    if (!type) return null

    const data = Buffer.from(await response.arrayBuffer())
    if (data.length > 10_485_760) return null

    const originalWidth = Math.max(1, Number(node.attrs?.width ?? 600))
    const originalHeight = Math.max(1, Number(node.attrs?.height ?? 400))
    const scale = Math.min(1, 600 / originalWidth, 800 / originalHeight)
    return [source, {
      data,
      type,
      width: Math.round(originalWidth * scale),
      height: Math.round(originalHeight * scale),
      alt: String(node.attrs?.alt ?? ''),
    }]
  } catch {
    return null
  }
}

async function loadExportImages(node: ProseMirrorNode) {
  const imageNodes: ProseMirrorNode[] = []
  const visit = (value: ProseMirrorNode) => {
    if (value.type === 'image') imageNodes.push(value)
    for (const child of value.content ?? []) visit(child)
  }
  visit(node)

  const loaded = await Promise.all(imageNodes.map(fetchExportImage))
  return new Map(loaded.filter((value): value is [string, ExportImage] => value !== null))
}

function listParagraph(node: ProseMirrorNode, list?: { ordered: boolean; index: number; level: number }) {
  const prefix = node.type === 'taskItem'
    ? (node.attrs?.checked ? '☑ ' : '☐ ')
    : list?.ordered ? `${list.index}. ` : '• '
  return new Paragraph({
    indent: { left: 360 + (list?.level ?? 0) * 360 },
    children: [new TextRun(prefix), ...inlineChildren(node)],
  })
}

function tableBlock(node: ProseMirrorNode, assets: Map<string, ExportImage>) {
  const rows = (node.content ?? [])
    .filter((child) => child.type === 'tableRow')
    .map((row) => new TableRow({
      children: (row.content ?? []).map((cell) => {
        const isHeader = cell.type === 'tableHeader'
        const paragraphs = docxBlocks(cell, assets).filter((block): block is Paragraph => block instanceof Paragraph)
        return new TableCell({
          shading: isHeader ? { fill: 'F0F2F7' } : undefined,
          children: paragraphs.length ? paragraphs : [new Paragraph({ children: inlineChildren(cell) })],
        })
      }),
    }))
  return rows.length ? new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }) : null
}

function docxBlocks(
  node: ProseMirrorNode,
  assets: Map<string, ExportImage>,
  list?: { ordered: boolean; index: number; level: number },
): Array<Paragraph | Table> {
  if (node.type === 'doc') return (node.content ?? []).flatMap((child) => docxBlocks(child, assets))
  if (node.type === 'heading') {
    const level = Math.min(5, Math.max(0, Number(node.attrs?.level ?? 1) - 1))
    return [new Paragraph({ heading: headingLevels[level], alignment: alignments[node.attrs?.textAlign], children: inlineChildren(node) })]
  }
  if (node.type === 'paragraph') return [new Paragraph({ alignment: alignments[node.attrs?.textAlign], children: inlineChildren(node) })]
  if (node.type === 'blockquote') return [new Paragraph({ indent: { left: 720 }, children: inlineChildren(node) })]
  if (node.type === 'codeBlock') return [new Paragraph({ children: [new TextRun({ text: prosemirrorText(node), font: 'Courier New' })], shading: { fill: 'F3F4F6' } })]
  if (node.type === 'horizontalRule') return [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '999999' } } })]
  if (node.type === 'image') {
    const image = assets.get(imageSource(node))
    const alt = String(node.attrs?.alt ?? 'decorative image')
    const children = image
      ? [new ImageRun({ data: image.data, type: image.type, transformation: { width: image.width, height: image.height }, altText: { name: image.alt || 'Image', description: image.alt || 'Image', title: image.alt || 'Image' } })]
      : [new TextRun({ text: `[Image: ${alt}]`, italics: true })]
    return [new Paragraph({ children })]
  }
  if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
    return (node.content ?? []).flatMap((child, index) => docxBlocks(child, assets, {
      ordered: node.type === 'orderedList',
      index: index + 1,
      level: list ? list.level + 1 : 0,
    }))
  }
  if (node.type === 'listItem' || node.type === 'taskItem') return [listParagraph(node, list)]
  if (node.type === 'table') {
    const table = tableBlock(node, assets)
    return table ? [table] : []
  }
  return (node.content ?? []).flatMap((child) => docxBlocks(child, assets))
}

type PdfSegment = {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  link?: string
  color?: string
}

function collectPdfSegments(node: ProseMirrorNode, segments: PdfSegment[] = []): PdfSegment[] {
  if (node.type === 'text') {
    const marks = node.marks ?? []
    const textStyle = marks.find((mark) => mark.type === 'textStyle')?.attrs ?? {}
    const link = marks.find((mark) => mark.type === 'link')?.attrs?.href
    segments.push({
      text: node.text ?? '',
      bold: marks.some((mark) => mark.type === 'bold'),
      italic: marks.some((mark) => mark.type === 'italic'),
      underline: marks.some((mark) => mark.type === 'underline'),
      strike: marks.some((mark) => mark.type === 'strike'),
      link: link ? String(link) : undefined,
      color: textStyle.color ? String(textStyle.color) : undefined,
    })
    return segments
  }
  if (node.type === 'hardBreak') {
    segments.push({ text: '\n', bold: false, italic: false, underline: false, strike: false })
    return segments
  }
  for (const child of node.content ?? []) collectPdfSegments(child, segments)
  return segments
}

function pdfFontFor(seg: PdfSegment) {
  if (seg.bold && seg.italic) return 'Helvetica-BoldOblique'
  if (seg.bold) return 'Helvetica-Bold'
  if (seg.italic) return 'Helvetica-Oblique'
  return 'Helvetica'
}

function renderPdfSegments(
  doc: PDFKit.PDFDocument,
  segments: PdfSegment[],
  options: PDFKit.Mixins.TextOptions = {},
  prefix = '',
) {
  const full = prefix ? [{ text: prefix, bold: false, italic: false, underline: false, strike: false }, ...segments] : segments
  if (!full.length) {
    doc.text(' ', options)
    return
  }
  full.forEach((seg, index) => {
    const isLast = index === full.length - 1
    doc.font(pdfFontFor(seg))
    if (seg.link) doc.fillColor('#3b49df')
    else if (seg.color && /^#[0-9a-f]{3,6}$/i.test(seg.color)) doc.fillColor(seg.color)
    else doc.fillColor('#172033')
    doc.text(seg.text || (isLast ? ' ' : ''), {
      ...(index === 0 ? options : {}),
      underline: seg.underline || Boolean(seg.link),
      strike: seg.strike,
      ...(seg.link ? { link: seg.link } : {}),
      continued: !isLast,
    })
  })
  doc.font('Helvetica').fillColor('#172033')
}

function renderPdfNode(
  doc: PDFKit.PDFDocument,
  node: ProseMirrorNode,
  assets: Map<string, ExportImage>,
  list?: { ordered: boolean; index: number; level: number },
) {
  if (node.type === 'heading') {
    const size = Math.max(12, 24 - Number(node.attrs?.level ?? 1) * 2)
    doc.moveDown(0.4).font('Helvetica-Bold').fontSize(size).text(prosemirrorText(node), { align: node.attrs?.textAlign || 'left' })
    doc.font('Helvetica').fontSize(11)
    return
  }
  if (node.type === 'paragraph') {
    renderPdfSegments(doc, collectPdfSegments(node), { align: node.attrs?.textAlign || 'left' })
    doc.moveDown(0.35)
    return
  }
  if (node.type === 'blockquote') {
    doc.font('Helvetica-Oblique').fillColor('#475569').text(prosemirrorText(node), { indent: 24 })
    doc.font('Helvetica').fillColor('#172033')
    return
  }
  if (node.type === 'codeBlock') {
    doc.font('Courier').fontSize(9).text(prosemirrorText(node), { indent: 18 })
    doc.font('Helvetica').fontSize(11)
    return
  }
  if (node.type === 'horizontalRule') {
    const y = doc.y
    doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.width - doc.page.margins.right, y).strokeColor('#999999').stroke()
    doc.moveDown()
    return
  }
  if (node.type === 'image') {
    const image = assets.get(imageSource(node))
    const alt = String(node.attrs?.alt ?? '')
    if (image && image.type !== 'gif') {
      doc.image(image.data, { fit: [Math.min(500, image.width), Math.min(700, image.height)] })
      if (alt) doc.font('Helvetica-Oblique').fontSize(9).fillColor('#475569').text(alt).font('Helvetica').fontSize(11).fillColor('#172033')
      doc.moveDown(0.4)
    } else {
      doc.font('Helvetica-Oblique').text(`[Image: ${alt || 'decorative image'}]`)
      doc.font('Helvetica')
    }
    return
  }
  if (node.type === 'tableRow') {
    const cells = node.content ?? []
    const isHeaderRow = cells.some((cell) => cell.type === 'tableHeader')
    if (isHeaderRow) doc.font('Helvetica-Bold')
    doc.text(cells.map(prosemirrorText).join('  |  '))
    if (isHeaderRow) doc.font('Helvetica')
    return
  }
  if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
    const level = list ? list.level + 1 : 0
    ;(node.content ?? []).forEach((child, index) => {
      renderPdfNode(doc, child, assets, { ordered: node.type === 'orderedList', index: index + 1, level })
    })
    return
  }
  if (node.type === 'listItem' || node.type === 'taskItem') {
    const prefix = node.type === 'taskItem'
      ? (node.attrs?.checked ? '[x] ' : '[ ] ')
      : list?.ordered ? `${list.index}. ` : '• '
    const level = list?.level ?? 0
    renderPdfSegments(doc, collectPdfSegments(node), { indent: 18 + level * 14 }, prefix)
    return
  }
  if (node.type === 'inkSketch') {
    const strokes = Array.isArray(node.attrs?.strokes) ? (node.attrs.strokes as InkStrokeExport[]) : []
    const srcWidth = Math.max(100, Number(node.attrs?.width || 720))
    const srcHeight = Math.max(80, Number(node.attrs?.height || 260))
    const targetWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right
    const scale = targetWidth / srcWidth
    const targetHeight = srcHeight * scale
    if (doc.y + targetHeight > doc.page.height - doc.page.margins.bottom) doc.addPage()
    const startX = doc.page.margins.left
    const startY = doc.y
    doc.save()
    doc.roundedRect(startX, startY, targetWidth, targetHeight, 6).strokeColor('#d7deea').lineWidth(0.75).stroke()
    renderInkStrokesOnPdf(doc, strokes, startX, startY, scale)
    doc.restore()
    doc.y = startY + targetHeight + 12
    return
  }
  for (const child of node.content ?? []) renderPdfNode(doc, child, assets, list)
}

function renderInkStrokesOnPdf(
  doc: PDFKit.PDFDocument,
  strokes: InkStrokeExport[],
  offsetX: number,
  offsetY: number,
  scale: number,
) {
  for (const stroke of strokes) {
    if (!stroke.points?.length) continue
    const color = /^#[0-9a-f]{3,6}$/i.test(stroke.color || '') ? stroke.color : '#172033'
    const isHighlighter = stroke.tool === 'highlighter'
    doc.save()
    doc.strokeColor(color)
      .strokeOpacity(isHighlighter ? 0.34 : 1)
      .lineWidth(Math.max(0.8, (stroke.width || 3) * scale * (isHighlighter ? 2.2 : 1)))
      .lineCap('round')
      .lineJoin('round')
    const [first, ...rest] = stroke.points
    if (first) {
      doc.moveTo(offsetX + first[0] * scale, offsetY + first[1] * scale)
      if (rest.length === 0) {
        doc.lineTo(offsetX + first[0] * scale + 0.5, offsetY + first[1] * scale + 0.5)
      } else {
        for (const pt of rest) doc.lineTo(offsetX + pt[0] * scale, offsetY + pt[1] * scale)
      }
      doc.stroke()
    }
    doc.restore()
  }
}

export async function exportWhiteboardPdf(pages: InkPageExport[], pageSize: ExportPageSize): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: pageSize.toUpperCase() as 'A4' | 'LETTER',
      margin: 42,
      info: { Title: 'Northstar Whiteboard export' },
    })
    const chunks: Buffer[] = []
    const stream = new PassThrough()
    stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    stream.on('end', () => resolve(Buffer.concat(chunks)))
    stream.on('error', reject)
    doc.pipe(stream)

    const safePages = pages.length ? pages : [{
      id: 'page-1',
      title: 'Page 1',
      template: 'blank' as const,
      width: 960,
      height: 1240,
      strokes: [],
      text: '',
      textHtml: '',
    }]

    safePages.forEach((page, index) => {
      if (index > 0) doc.addPage()
      const left = doc.page.margins.left
      const top = doc.page.margins.top
      const contentWidth = doc.page.width - left - doc.page.margins.right
      const contentHeight = doc.page.height - top - doc.page.margins.bottom - 24
      const scale = Math.min(contentWidth / Math.max(1, page.width), contentHeight / Math.max(1, page.height))
      const drawW = page.width * scale
      const drawH = page.height * scale
      const originX = left + (contentWidth - drawW) / 2
      const originY = top

      doc.save()
      doc.rect(originX, originY, drawW, drawH).strokeColor('#cbd5e1').lineWidth(0.75).stroke()
      if (page.template === 'lined' || page.template === 'grid') {
        doc.strokeColor('#e2e8f0').lineWidth(0.45)
        const step = 36 * scale
        for (let y = originY + step; y < originY + drawH; y += step) {
          doc.moveTo(originX, y).lineTo(originX + drawW, y).stroke()
        }
        if (page.template === 'grid') {
          for (let x = originX + step; x < originX + drawW; x += step) {
            doc.moveTo(x, originY).lineTo(x, originY + drawH).stroke()
          }
        }
      } else if (page.template === 'dotted') {
        doc.fillColor('#cbd5e1')
        const step = 32 * scale
        for (let y = originY + step; y < originY + drawH; y += step) {
          for (let x = originX + step; x < originX + drawW; x += step) {
            doc.circle(x, y, 0.75).fill()
          }
        }
      }
      if (page.text) {
        doc.font('Helvetica').fontSize(10).fillColor('#172033').text(page.text, originX + 14, originY + 14, { width: drawW - 28 })
      }
      renderInkStrokesOnPdf(doc, page.strokes, originX, originY, scale)
      doc.restore()

      doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text(`${page.title} · Page ${index + 1} of ${safePages.length}`, left, doc.page.height - 32, { width: contentWidth, align: 'center' })
    })

    doc.end()
  })
}

async function pdfBuffer(json: ProseMirrorNode, assets: Map<string, ExportImage>, pageSize: ExportPageSize) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: pageSize.toUpperCase() as 'A4' | 'LETTER',
      margin: 72,
      info: { Title: 'Northstar Workspace export' },
    })
    const chunks: Buffer[] = []
    const stream = new PassThrough()
    stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    stream.on('end', () => resolve(Buffer.concat(chunks)))
    stream.on('error', reject)
    doc.pipe(stream)
    doc.fontSize(11)
    renderPdfNode(doc, json, assets)
    doc.end()
  })
}

export async function exportDocument(json: ProseMirrorNode, pageSize: ExportPageSize, format: ExportFormat) {
  const assets = await loadExportImages(json)
  if (format === 'pdf') return pdfBuffer(json, assets, pageSize)

  return Packer.toBuffer(new DocxDocument({
    sections: [{
      properties: {
        page: {
          size: pageSize === 'letter'
            ? { width: 12240, height: 15840 }
            : { width: 11906, height: 16838 },
        },
      },
      children: docxBlocks(json, assets),
    }],
  }))
}
