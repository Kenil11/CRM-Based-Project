/**
 * Unwraps Node Buffers, Uint8Arrays, or MongoDB BSON Binary instances from `.lean()` queries
 * into contiguous Buffer or Uint8Array views.
 */
export function toBuffer(value: unknown): Buffer {
  if (!value) return Buffer.alloc(0)
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  if (typeof value === 'object') {
    const candidate = value as {
      buffer?: unknown
      position?: number
      length?: () => number
      value?: (asRaw?: boolean) => unknown
    }
    if (candidate.buffer instanceof Uint8Array) {
      const len = typeof candidate.length === 'function'
        ? candidate.length()
        : (typeof candidate.position === 'number' ? candidate.position : candidate.buffer.byteLength)
      return Buffer.from(
        candidate.buffer.buffer,
        candidate.buffer.byteOffset,
        Math.max(0, Math.min(len, candidate.buffer.byteLength)),
      )
    }
    if (typeof candidate.value === 'function') {
      const raw = candidate.value(true)
      if (raw instanceof Uint8Array) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
    }
  }
  return Buffer.alloc(0)
}

export function toUint8Array(value: unknown): Uint8Array {
  const buf = toBuffer(value)
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
}
