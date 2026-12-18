import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }

export function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

export function relativeTime(value: string) {
  const delta = new Date(value).getTime() - Date.now()
  const abs = Math.abs(delta)
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (abs < 60_000) return format.format(Math.round(delta / 1000), 'second')
  if (abs < 3_600_000) return format.format(Math.round(delta / 60_000), 'minute')
  if (abs < 86_400_000) return format.format(Math.round(delta / 3_600_000), 'hour')
  return format.format(Math.round(delta / 86_400_000), 'day')
}

export function textFromTiptap(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const record = node as { text?: unknown; content?: unknown }
  if (typeof record.text === 'string') return record.text
  if (Array.isArray(record.content)) return record.content.map(textFromTiptap).join(' ')
  return ''
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

export function base64(bytes: Uint8Array) {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

export function fromBase64(encoded: string): Uint8Array {
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))
