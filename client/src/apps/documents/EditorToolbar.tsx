import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import type { Editor } from '@tiptap/react'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, CheckSquare, Code2, Columns3, Eraser, Highlighter,
  ImagePlus, Italic, Link2, List, ListOrdered, Merge, Minus, PanelTop, PenTool, Quote, Redo2, Rows3, Scissors,
  Settings2, Strikethrough, Table2, Trash2, Underline, Undo2,
} from 'lucide-react'
import { Button, IconButton, InteractiveButton, Modal, Select } from '../../components/ui'
import { cn } from '../../lib/utils'

type Tab = 'home' | 'insert' | 'layout' | 'review'

export default function EditorToolbar({
  editor,
  tab,
  setTab,
  readOnly,
  pageSize,
  onPageSize,
  onImage,
  onComments,
  onVersions,
}: {
  editor: Editor | null
  tab: Tab
  setTab: (tab: Tab) => void
  readOnly: boolean
  pageSize: 'a4' | 'letter'
  onPageSize: (size: 'a4' | 'letter') => void
  onImage: (file: File, alt: string, width: number) => Promise<void>
  onComments: () => void
  onVersions: () => void
}) {
  const [link, setLink] = useState(false)
  const [image, setImage] = useState(false)
  const [imageProperties, setImageProperties] = useState(false)

  if (!editor) return <div className="h-[7.25rem] border-b border-line bg-panel" />

  const roReason = readOnly ? ' (available to editors only)' : ''

  return (
    <div className="border-b border-line bg-panel no-print">
      <div className="flex h-9 items-end gap-1 border-b border-line px-5" role="tablist" aria-label="Editor ribbon">
        {(['home', 'insert', 'layout', 'review'] as const).map((value) => (
          <InteractiveButton
            key={value}
            role="tab"
            hoverScale={1.02}
            tapScale={0.96}
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'relative h-9 px-3 text-xs font-medium capitalize text-muted hover:text-ink',
              tab === value && 'text-brand',
            )}
          >
            {value}
            {tab === value && (
              <motion.span
                layoutId="editor-ribbon-underline"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.45 }}
                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand"
                aria-hidden="true"
              />
            )}
          </InteractiveButton>
        ))}
      </div>
      <div className="flex min-h-[5rem] items-stretch gap-1 overflow-x-auto px-4 py-2">
        {tab === 'home' && (
          <>
            <Group label="Undo">
              <Tool label={readOnly ? `Undo${roReason}` : !editor.can().undo() ? 'Undo (nothing to undo)' : 'Undo'} onClick={() => editor.chain().focus().undo().run()} disabled={readOnly || !editor.can().undo()}><Undo2 /></Tool>
              <Tool label={readOnly ? `Redo${roReason}` : !editor.can().redo() ? 'Redo (nothing to redo)' : 'Redo'} onClick={() => editor.chain().focus().redo().run()} disabled={readOnly || !editor.can().redo()}><Redo2 /></Tool>
            </Group>
            <Group label="Text">
              <Select
                aria-label="Text style"
                title={readOnly ? `Text style${roReason}` : 'Text style'}
                className="h-8 w-28 text-xs"
                value={headingValue(editor)}
                onChange={(e) => {
                  const value = e.target.value
                  if (value === 'paragraph') editor.chain().focus().setParagraph().run()
                  else editor.chain().focus().toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 }).run()
                }}
                disabled={readOnly}
              >
                <option value="paragraph">Paragraph</option>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={`h${n}`}>Heading {n}</option>)}
              </Select>
              <Select
                aria-label="Font family"
                title={readOnly ? `Font family${roReason}` : 'Font family'}
                className="h-8 w-28 text-xs"
                value={editor.getAttributes('textStyle').fontFamily ?? ''}
                onChange={(e) => e.target.value ? editor.chain().focus().setFontFamily(e.target.value).run() : editor.chain().focus().unsetFontFamily().run()}
                disabled={readOnly}
              >
                <option value="">Default font</option>
                <option value="Arial">Arial</option>
                <option value="Georgia">Georgia</option>
                <option value="'Times New Roman'">Times New Roman</option>
                <option value="'Courier New'">Courier New</option>
              </Select>
              <Select
                aria-label="Font size"
                title={readOnly ? `Font size${roReason}` : 'Font size'}
                className="h-8 w-[4.5rem] text-xs"
                value={editor.getAttributes('textStyle').fontSize ?? ''}
                onChange={(e) => e.target.value ? editor.chain().focus().setFontSize(e.target.value).run() : editor.chain().focus().unsetFontSize().run()}
                disabled={readOnly}
              >
                <option value="">Size</option>
                {[10, 11, 12, 14, 16, 18, 24, 32, 40].map((n) => <option key={n} value={`${n}px`}>{n}</option>)}
              </Select>
            </Group>
            <Group label="Format">
              <Tool label={`Bold${roReason}`} active={editor.isActive('bold')} disabled={readOnly} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></Tool>
              <Tool label={`Italic${roReason}`} active={editor.isActive('italic')} disabled={readOnly} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></Tool>
              <Tool label={`Underline${roReason}`} active={editor.isActive('underline')} disabled={readOnly} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline /></Tool>
              <Tool label={`Strikethrough${roReason}`} active={editor.isActive('strike')} disabled={readOnly} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough /></Tool>
              <label className={cn('relative grid size-8 cursor-pointer place-items-center rounded-md text-muted hover:bg-canvas', readOnly && 'pointer-events-none opacity-50')} title={`Text color${roReason}`}>
                <span className="text-sm font-bold underline decoration-brand decoration-2">A</span>
                <input aria-label="Text color" disabled={readOnly} type="color" className="absolute inset-0 opacity-0" onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} />
              </label>
              <label className={cn('relative grid size-8 cursor-pointer place-items-center rounded-md text-muted hover:bg-canvas', readOnly && 'pointer-events-none opacity-50')} title={`Highlight${roReason}`}>
                <Highlighter className="size-4" />
                <input aria-label="Highlight color" disabled={readOnly} type="color" className="absolute inset-0 opacity-0" onChange={(e) => editor.chain().focus().setHighlight({ color: e.target.value }).run()} />
              </label>
              <Tool
                label={`Clear formatting${roReason}`}
                disabled={readOnly}
                onClick={() => editor.chain().focus().unsetColor().unsetHighlight().unsetAllMarks().run()}
              >
                <Eraser />
              </Tool>
            </Group>
            <Group label="Paragraph">
              <Tool label={`Bullet list${roReason}`} active={editor.isActive('bulletList')} disabled={readOnly} onClick={() => editor.chain().focus().toggleBulletList().run()}><List /></Tool>
              <Tool label={`Numbered list${roReason}`} active={editor.isActive('orderedList')} disabled={readOnly} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered /></Tool>
              <Tool label={`Checklist${roReason}`} active={editor.isActive('taskList')} disabled={readOnly} onClick={() => editor.chain().focus().toggleTaskList().run()}><CheckSquare /></Tool>
              {(['left', 'center', 'right', 'justify'] as const).map((value) => (
                <Tool
                  key={value}
                  label={`Align ${value}${roReason}`}
                  active={editor.isActive({ textAlign: value })}
                  disabled={readOnly}
                  onClick={() => editor.chain().focus().setTextAlign(value).run()}
                >
                  {value === 'left' ? <AlignLeft /> : value === 'center' ? <AlignCenter /> : value === 'right' ? <AlignRight /> : <AlignJustify />}
                </Tool>
              ))}
            </Group>
          </>
        )}
        {tab === 'insert' && (
          <>
            <Group label="Content">
              <Tool label={`Add link${roReason}`} active={editor.isActive('link')} disabled={readOnly} onClick={() => setLink(true)}><Link2 /></Tool>
              <Tool label={`Add image${roReason}`} disabled={readOnly} onClick={() => setImage(true)}><ImagePlus /></Tool>
              <Tool label={`Add ink sketch${roReason}`} disabled={readOnly} onClick={() => editor.chain().focus().insertInkSketch().run()}><PenTool /></Tool>
              <Tool
                label={readOnly ? `Image options${roReason}` : !editor.isActive('image') ? 'Image options (select an image first)' : 'Image options'}
                disabled={readOnly || !editor.isActive('image')}
                onClick={() => setImageProperties(true)}
              >
                <Settings2 />
              </Tool>
              <Tool label={`Horizontal rule${roReason}`} disabled={readOnly} onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus /></Tool>
              <Tool label={`Block quote${roReason}`} active={editor.isActive('blockquote')} disabled={readOnly} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote /></Tool>
              <Tool label={`Code block${roReason}`} active={editor.isActive('codeBlock')} disabled={readOnly} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code2 /></Tool>
            </Group>
            <Group label="Table">
              <Tool label={`Insert 3 by 3 table${roReason}`} disabled={readOnly} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 /></Tool>
              <Tool label={readOnly ? `Add row${roReason}` : !editor.can().addRowAfter() ? 'Add row (place cursor inside a table)' : 'Add row'} disabled={readOnly || !editor.can().addRowAfter()} onClick={() => editor.chain().focus().addRowAfter().run()}><Rows3 /></Tool>
              <Tool label={readOnly ? `Delete row${roReason}` : !editor.can().deleteRow() ? 'Delete row (place cursor inside a table)' : 'Delete row'} disabled={readOnly || !editor.can().deleteRow()} onClick={() => editor.chain().focus().deleteRow().run()}><Rows3 className="text-danger" /></Tool>
              <Tool label={readOnly ? `Add column${roReason}` : !editor.can().addColumnAfter() ? 'Add column (place cursor inside a table)' : 'Add column'} disabled={readOnly || !editor.can().addColumnAfter()} onClick={() => editor.chain().focus().addColumnAfter().run()}><Columns3 /></Tool>
              <Tool label={readOnly ? `Delete column${roReason}` : !editor.can().deleteColumn() ? 'Delete column (place cursor inside a table)' : 'Delete column'} disabled={readOnly || !editor.can().deleteColumn()} onClick={() => editor.chain().focus().deleteColumn().run()}><Columns3 className="text-danger" /></Tool>
              <Tool label={readOnly ? `Merge cells${roReason}` : !editor.can().mergeCells() ? 'Merge cells (select multiple table cells)' : 'Merge cells'} disabled={readOnly || !editor.can().mergeCells()} onClick={() => editor.chain().focus().mergeCells().run()}><Merge /></Tool>
              <Tool label={readOnly ? `Split cell${roReason}` : !editor.can().splitCell() ? 'Split cell (select a merged cell)' : 'Split cell'} disabled={readOnly || !editor.can().splitCell()} onClick={() => editor.chain().focus().splitCell().run()}><Scissors /></Tool>
              <Tool label={readOnly ? `Toggle header row${roReason}` : !editor.can().toggleHeaderRow() ? 'Toggle header row (place cursor inside a table)' : 'Toggle header row'} disabled={readOnly || !editor.can().toggleHeaderRow()} onClick={() => editor.chain().focus().toggleHeaderRow().run()}><PanelTop /></Tool>
              <Tool label={readOnly ? `Delete table${roReason}` : !editor.can().deleteTable() ? 'Delete table (place cursor inside a table)' : 'Delete table'} disabled={readOnly || !editor.can().deleteTable()} onClick={() => editor.chain().focus().deleteTable().run()}><Trash2 className="text-danger" /></Tool>
            </Group>
          </>
        )}
        {tab === 'layout' && (
          <Group label="Page">
            <div className="px-2">
              <label className="mb-1 block text-[10px] text-muted" htmlFor="doc-page-size">Page size</label>
              <Select id="doc-page-size" value={pageSize} onChange={(e) => onPageSize(e.target.value as 'a4' | 'letter')} disabled={readOnly}>
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
              </Select>
            </div>
          </Group>
        )}
        {tab === 'review' && (
          <Group label="Review">
            <Button variant="secondary" size="sm" onClick={onComments}>Comments</Button>
            <Button variant="secondary" size="sm" onClick={onVersions}>Version history</Button>
          </Group>
        )}
      </div>
      <LinkDialog
        open={link}
        initialUrl={String(editor.getAttributes('link').href ?? '')}
        hasLink={editor.isActive('link')}
        onClose={() => setLink(false)}
        onSave={(href) => {
          editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
          setLink(false)
        }}
        onRemove={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run()
          setLink(false)
        }}
      />
      <ImageDialog
        open={image}
        onClose={() => setImage(false)}
        onSave={async (file, alt, width) => {
          await onImage(file, alt, width)
          setImage(false)
        }}
      />
      <ImagePropertiesDialog
        open={imageProperties}
        onClose={() => setImageProperties(false)}
        initialAlt={String(editor.getAttributes('image').alt ?? '')}
        initialWidth={Number(editor.getAttributes('image').width ?? 480)}
        onSave={(alt, width) => {
          editor.chain().focus().updateAttributes('image', { alt, width }).run()
          setImageProperties(false)
        }}
      />
    </div>
  )
}

function headingValue(editor: Editor) {
  for (const level of [1, 2, 3, 4, 5, 6] as const) {
    if (editor.isActive('heading', { level })) return `h${level}`
  }
  return 'paragraph'
}

function Group({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('relative flex shrink-0 flex-col justify-between border-r border-line px-2 pb-1', className)}>
      <div className="flex h-10 items-center gap-0.5">{children}</div>
      <span className="mt-1 text-center text-[9px] font-medium uppercase tracking-wider text-muted">{label}</span>
    </div>
  )
}

function Tool({ label, active, children, ...props }: { label: string; active?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <IconButton label={label} aria-pressed={active} className={cn('size-8 [&_svg]:size-4', active && 'bg-brand-soft text-brand')} {...props}>{children}</IconButton>
}

function isValidLink(value: string) {
  return /^https?:\/\/.+/.test(value) || /^mailto:.+@.+/.test(value)
}

function LinkDialog({
  open,
  initialUrl,
  hasLink,
  onClose,
  onSave,
  onRemove,
}: {
  open: boolean
  initialUrl: string
  hasLink: boolean
  onClose: () => void
  onSave: (url: string) => void
  onRemove: () => void
}) {
  const [url, setUrl] = useState('https://')
  useEffect(() => {
    if (open) setUrl(initialUrl || 'https://')
  }, [open, initialUrl])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hasLink ? 'Edit link' : 'Add link'}
      footer={
        <>
          {hasLink && <Button variant="ghost" onClick={onRemove}>Remove link</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!isValidLink(url.trim())} onClick={() => onSave(url.trim())}>Save link</Button>
        </>
      }
    >
      <label className="grid gap-1.5 text-sm font-medium">
        Web or email address
        <input
          autoFocus
          className="h-10 rounded-lg border border-line bg-panel px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com or mailto:team@company.com"
        />
      </label>
    </Modal>
  )
}

function ImageDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean
  onClose: () => void
  onSave: (file: File, alt: string, width: number) => Promise<void>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [width, setWidth] = useState(480)
  const [busy, setBusy] = useState(false)
  const [decorative, setDecorative] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) {
      setFile(null)
      setAlt('')
      setWidth(480)
      setBusy(false)
      setDecorative(false)
      setError('')
      if (input.current) input.current.value = ''
    }
  }, [open])

  function onSelectFile(next: File | null) {
    setError('')
    if (!next) { setFile(null); return }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(next.type) || next.size > 10 * 1024 * 1024) {
      setFile(null)
      setError('Choose a JPEG, PNG, WebP, or GIF image up to 10 MiB.')
      return
    }
    setFile(next)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Insert image"
      description="JPEG, PNG, WebP, or GIF · up to 10 MiB"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!file || (!decorative && !alt.trim()) || busy}
            onClick={async () => {
              if (!file) return
              setBusy(true)
              setError('')
              try {
                await onSave(file, decorative ? '' : alt.trim(), width)
              } catch (err) {
                setError(err instanceof Error ? err.message : 'The image could not be uploaded.')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Uploading…' : 'Insert image'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <input
          ref={input}
          type="file"
          aria-label="Choose image file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
          className="w-full rounded-lg border border-dashed border-line p-5 text-sm"
        />
        <label className="grid gap-1.5 text-sm font-medium">
          Alt text
          <input
            disabled={decorative}
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            maxLength={300}
            className="h-10 rounded-lg border border-line bg-panel px-3 disabled:opacity-50"
            placeholder="Describe what this image shows"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={decorative} onChange={(e) => setDecorative(e.target.checked)} />
          This image is decorative
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Width: {width}px
          <input type="range" min="160" max="700" step="20" value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  )
}

function ImagePropertiesDialog({
  open,
  onClose,
  onSave,
  initialAlt,
  initialWidth,
}: {
  open: boolean
  onClose: () => void
  onSave: (alt: string, width: number) => void
  initialAlt: string
  initialWidth: number
}) {
  const [alt, setAlt] = useState(initialAlt)
  const [width, setWidth] = useState(initialWidth)
  const [decorative, setDecorative] = useState(initialAlt === '')

  useEffect(() => {
    if (open) {
      setAlt(initialAlt)
      setWidth(Number.isFinite(initialWidth) && initialWidth >= 160 ? Math.min(700, initialWidth) : 480)
      setDecorative(initialAlt === '')
    }
  }, [open, initialAlt, initialWidth])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Image options"
      description="Resize the selected image and keep its description useful."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!decorative && !alt.trim()} onClick={() => onSave(decorative ? '' : alt.trim(), width)}>Apply</Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="grid gap-1.5 text-sm font-medium">
          Alt text
          <input disabled={decorative} value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={300} className="h-10 rounded-lg border border-line bg-panel px-3 disabled:opacity-50" />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={decorative} onChange={(event) => setDecorative(event.target.checked)} />
          This image is decorative
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Width: {width}px
          <input type="range" min="160" max="700" step="20" value={width} onChange={(event) => setWidth(Number(event.target.value))} />
        </label>
      </div>
    </Modal>
  )
}
