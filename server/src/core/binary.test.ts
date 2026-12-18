import { Binary } from 'bson'
import { describe, expect, it } from 'vitest'
import { toBuffer, toUint8Array } from './binary.js'

describe('binary conversion helpers', () => {
  it('unwraps MongoDB BSON Binary instances from lean queries cleanly', () => {
    const source = Buffer.from([1, 2, 3, 4, 5])
    const binary = new Binary(source)
    expect(toBuffer(binary)).toEqual(source)
    expect(Array.from(toUint8Array(binary))).toEqual([1, 2, 3, 4, 5])
  })

  it('preserves Buffer and Uint8Array slices and handles empty inputs', () => {
    const arr = new Uint8Array([9, 8, 7, 6]).subarray(1, 3)
    expect(Array.from(toBuffer(arr))).toEqual([8, 7])
    expect(toBuffer(null)).toEqual(Buffer.alloc(0))
  })
})
