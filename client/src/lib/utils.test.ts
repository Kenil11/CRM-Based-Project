import { describe, expect, it, vi } from 'vitest'
import { base64, cn, relativeTime, textFromTiptap } from './utils'

describe('workspace utilities', () => {
  it('merges Tailwind classes predictably', () => expect(cn('px-2 text-sm', false, 'px-4')).toBe('text-sm px-4'))
  it('extracts text recursively from Tiptap JSON', () => expect(textFromTiptap({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }, { type: 'text', text: 'team' }] }] })).toContain('Hello team'))
  it('encodes binary comment anchors', () => expect(base64(new Uint8Array([72, 105]))).toBe('SGk='))
  it('formats nearby timestamps', () => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-01-01T12:00:00Z')); expect(relativeTime('2026-01-01T11:55:00Z')).toContain('minute'); vi.useRealTimers() })
})
