import { describe, expect, it } from 'vitest'
import { decodeCursor, decodeObjectIdCursor, encodeCursor, pageInfo } from './pagination.js'

describe('cursor pagination helpers', () => {
  it('round-trips signed cursors and rejects signature mismatches', () => {
    const cursor = encodeCursor({ id: '507f1f77bcf86cd799439011', offset: 25, signature: 'docs:active' })
    expect(decodeCursor(cursor, 'docs:active')).toEqual({
      id: '507f1f77bcf86cd799439011',
      offset: 25,
      signature: 'docs:active',
    })
    expect(() => decodeCursor(cursor, 'docs:trash')).toThrow(/invalid for this query/i)
  })

  it('rejects malformed or non-ObjectId cursors', () => {
    expect(() => decodeCursor('not-valid-json', 'sig')).toThrow(/invalid for this query/i)
    const badId = encodeCursor({ id: 'not-an-object-id', signature: 'sig' })
    expect(() => decodeObjectIdCursor(badId, 'sig')).toThrow(/invalid for this query/i)
  })

  it('builds pageInfo accurately when more items exist', () => {
    const rows = [{ id: '1' }, { id: '2' }, { id: '3' }]
    const page = pageInfo(rows, 2, (item) => ({ id: item.id, signature: 's' }))
    expect(page.items).toHaveLength(2)
    expect(page.pageInfo.hasNextPage).toBe(true)
    expect(decodeCursor(page.pageInfo.nextCursor!, 's')?.id).toBe('2')
  })
})
