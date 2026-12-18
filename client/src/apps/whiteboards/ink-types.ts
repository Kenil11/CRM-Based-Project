export type PaperTemplate = 'blank' | 'lined' | 'grid' | 'dotted'
export type InkTool = 'pen' | 'highlighter' | 'eraser' | 'text'

export type InkPoint = [number, number, number?]

export interface InkStroke {
  id: string
  tool: 'pen' | 'highlighter'
  color: string
  width: number
  points: InkPoint[]
}

export interface InkPageMeta {
  id: string
  title: string
  template: PaperTemplate
  width: number
  height: number
}

export const inkColorSwatches = [
  { label: 'Obsidian ink', value: '#172033' },
  { label: 'Cobalt blue', value: '#2563eb' },
  { label: 'Indigo', value: '#4f46e5' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Crimson', value: '#dc2626' },
  { label: 'Amber marker', value: '#facc15' },
  { label: 'Pink marker', value: '#f472b6' },
  { label: 'White chalk', value: '#f8fafc' },
] as const

export const inkStrokeWidths = [2, 4, 7, 12] as const
