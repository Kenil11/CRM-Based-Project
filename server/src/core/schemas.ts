import { z } from 'zod'

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier')
export const paginationSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), cursor: z.string().max(2000).optional() })
export const roleSchema = z.enum(['admin', 'editor', 'viewer'])
export const sharePermissionSchema = z.enum(['editor', 'viewer'])
export const pageSizeSchema = z.enum(['a4', 'letter'])
export const noteColorSchema = z.enum(['yellow', 'blue', 'green', 'pink', 'purple', 'orange', 'gray'])

export const passwordSchema = z.string().min(12).max(200)
  .regex(/[a-z]/, 'Requires a lowercase letter')
  .regex(/[A-Z]/, 'Requires an uppercase letter')
  .regex(/\d/, 'Requires a number')
  .regex(/[^A-Za-z0-9]/, 'Requires a symbol')

const httpsOrMailto = (value: string) => value.startsWith('https://') || value.startsWith('mailto:')
const markSchema = z.object({
  type: z.enum(['bold', 'italic', 'underline', 'strike', 'link']),
  attrs: z.object({ href: z.string().max(2048).refine(httpsOrMailto) }).strict().optional(),
}).strict()
const nodeSchema: z.ZodType<Record<string, unknown>> = z.lazy(() => z.object({
  type: z.enum(['doc', 'paragraph', 'text', 'bulletList', 'listItem', 'taskList', 'taskItem', 'hardBreak', 'image']),
  text: z.string().max(100_000).optional(), marks: z.array(markSchema).max(20).optional(),
  attrs: z.record(z.string(), z.unknown()).optional(), content: z.array(nodeSchema).max(10_000).optional(),
}).strict())
export const tiptapDocumentSchema = nodeSchema.refine((node) => node.type === 'doc', 'Root node must be a document')

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function deriveNoteContent(content: Record<string, unknown>) {
  const text: string[] = []
  const images: Array<{ secureUrl: string; publicId: string; width: number; height: number; alt: string }> = []
  const visit = (node: Record<string, unknown>) => {
    if (node.type === 'text' && typeof node.text === 'string') text.push(node.text)
    if (node.type === 'paragraph' || node.type === 'listItem' || node.type === 'taskItem') text.push(' ')
    if (node.type === 'image' && node.attrs && typeof node.attrs === 'object') {
      const attrs = node.attrs as Record<string, unknown>
      const secureUrl = attrs.secureUrl ?? attrs.src
      const parsed = z.object({ secureUrl: z.string().url().startsWith('https://'), publicId: z.string().min(1).max(300), width: z.number().int().positive(), height: z.number().int().positive(), alt: z.string().max(500).default('') }).safeParse({ ...attrs, secureUrl })
      if (parsed.success) images.push(parsed.data)
    }
    if (Array.isArray(node.content)) for (const child of node.content) if (child && typeof child === 'object') visit(child as Record<string, unknown>)
  }
  visit(content)
  return { plainText: text.join('').replace(/\s+/g, ' ').trim(), images }
}

export function sanitizeNoteContent(content: Record<string, unknown>): Record<string, unknown> {
  const visit = (node: Record<string, any>): Record<string, unknown> => {
    const clean: Record<string, unknown> = { type: node.type }
    if (node.type === 'text') clean.text = String(node.text || '').slice(0, 100_000)
    if (Array.isArray(node.marks)) clean.marks = node.marks.flatMap((mark: Record<string, any>) => {
      if (!['bold', 'italic', 'underline', 'strike', 'link'].includes(mark.type)) return []
      if (mark.type !== 'link') return [{ type: mark.type }]
      const href = String(mark.attrs?.href || '')
      return httpsOrMailto(href) ? [{ type: 'link', attrs: { href } }] : []
    })
    if (node.type === 'taskItem') clean.attrs = { checked: Boolean(node.attrs?.checked) }
    if (node.type === 'image') {
      const secureUrl = String(node.attrs?.secureUrl || node.attrs?.src || '')
      const parsed = z.object({ secureUrl: z.string().url().startsWith('https://'), publicId: z.string().min(1).max(300), width: z.number().int().positive().max(20_000), height: z.number().int().positive().max(20_000), alt: z.string().max(500).default('') }).safeParse({ ...node.attrs, secureUrl })
      if (parsed.success) clean.attrs = parsed.data
      else clean.attrs = { secureUrl: '', publicId: '', width: 1, height: 1, alt: '' }
    }
    if (Array.isArray(node.content)) clean.content = node.content.filter((child: unknown) => child && typeof child === 'object').map((child: Record<string, any>) => visit(child))
    return clean
  }
  return visit(content)
}

export const emptyTiptapDocument = { type: 'doc', content: [{ type: 'paragraph' }] }
