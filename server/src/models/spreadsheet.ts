import mongoose, { type Model, type Types } from 'mongoose'
import { type ResourceShare, shareSchema, timestampOptions } from './shared.js'

export type CellAlign = 'left' | 'center' | 'right'
export type CellFormat = 'auto' | 'number' | 'currency' | 'percent'

export interface SpreadsheetCell {
  raw: string
  bold?: boolean
  align?: CellAlign
  format?: CellFormat
}

export interface SpreadsheetRecord {
  title: string
  ownerId: Types.ObjectId
  columns: number
  rows: number
  cells: Record<string, SpreadsheetCell>
  revision: number
  starredBy: Types.ObjectId[]
  shares: ResourceShare[]
  deletedAt: Date | null
  deletedBy: Types.ObjectId | null
  createdAt: Date
  updatedAt: Date
}

const spreadsheetSchema = new mongoose.Schema<SpreadsheetRecord>({
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 150, default: 'Untitled spreadsheet' },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  columns: { type: Number, min: 1, max: 26, default: 12 },
  rows: { type: Number, min: 1, max: 200, default: 30 },
  cells: { type: mongoose.Schema.Types.Mixed, default: {} },
  revision: { type: Number, default: 0, min: 0 },
  starredBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  shares: [shareSchema],
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, timestampOptions)

spreadsheetSchema.index({ ownerId: 1, deletedAt: 1, updatedAt: -1 })
spreadsheetSchema.index({ 'shares.userId': 1, deletedAt: 1 })
spreadsheetSchema.index({ title: 'text' })

export const Spreadsheet = (mongoose.models.Spreadsheet as Model<SpreadsheetRecord> | undefined)
  ?? mongoose.model<SpreadsheetRecord>('Spreadsheet', spreadsheetSchema)
