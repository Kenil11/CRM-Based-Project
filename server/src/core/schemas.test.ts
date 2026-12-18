import { describe, expect, it } from 'vitest'
import { deriveNoteContent, escapeRegex, passwordSchema, sanitizeNoteContent, tiptapDocumentSchema } from './schemas.js'

describe('input schemas', () => {
  it('enforces the enterprise password policy', () => {
    expect(passwordSchema.safeParse('lowercaseonly').success).toBe(false)
    expect(passwordSchema.safeParse('GoodPassword!1').success).toBe(true)
  })
  it('accepts only the constrained note document tree', () => {
    expect(tiptapDocumentSchema.safeParse({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] }).success).toBe(true)
    expect(tiptapDocumentSchema.safeParse({ type: 'doc', content: [{ type: 'script' }] }).success).toBe(false)
  })
  it('derives plain text and trusted image metadata from secureUrl or src', () => {
    const result = deriveNoteContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }, { type: 'image', attrs: { secureUrl: 'https://res.cloudinary.com/demo/image/upload/a.png', publicId: 'a', width: 10, height: 20, alt: 'A' } }] })
    expect(result.plainText).toBe('Hello world')
    expect(result.images).toHaveLength(1)

    const sanitized = sanitizeNoteContent({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Link', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
        { type: 'image', attrs: { src: 'https://res.cloudinary.com/demo/image/upload/b.png', publicId: 'b', width: 120, height: 80, alt: 'Chart' } },
      ],
    })
    expect((sanitized.content as any[])[0].content[0].marks).toEqual([])
    expect((sanitized.content as any[])[1].attrs).toEqual({
      secureUrl: 'https://res.cloudinary.com/demo/image/upload/b.png',
      publicId: 'b',
      width: 120,
      height: 80,
      alt: 'Chart',
    })
    expect(escapeRegex('a+b(c)?')).toBe('a\\+b\\(c\\)\\?')
  })
})
