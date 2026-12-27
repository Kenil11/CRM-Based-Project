import mongoose, { type Model, type Types } from 'mongoose'
import type { NoteColor } from './note.js'
import { timestampOptions } from './shared.js'

export type EventRepeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly'
export type EventLinkType = 'document' | 'whiteboard' | 'spreadsheet' | 'note'

export interface CalendarEventRecord {
  ownerId: Types.ObjectId
  title: string
  notes: string
  /** All-day events use midnight UTC of their first and last (inclusive) calendar day. */
  startsAt: Date
  endsAt: Date
  allDay: boolean
  color: NoteColor
  repeat: EventRepeat
  /** Last calendar day of a repeating event, as YYYY-MM-DD. */
  repeatUntil: string | null
  reminderMinutes: number | null
  attendeeIds: Types.ObjectId[]
  link: { type: EventLinkType; id: Types.ObjectId } | null
  /** Occurrences are identified by their calendar day, YYYY-MM-DD. */
  doneDays: string[]
  skippedDays: string[]
  deletedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const linkSchema = new mongoose.Schema({
  type: { type: String, enum: ['document', 'whiteboard', 'spreadsheet', 'note'], required: true },
  id: { type: mongoose.Schema.Types.ObjectId, required: true },
}, { _id: false, id: false })

const calendarEventSchema = new mongoose.Schema<CalendarEventRecord>({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 150 },
  notes: { type: String, default: '', maxlength: 2000 },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  allDay: { type: Boolean, default: false },
  color: { type: String, enum: ['yellow', 'blue', 'green', 'pink', 'purple', 'orange', 'gray'], default: 'blue' },
  repeat: { type: String, enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly'], default: 'none' },
  repeatUntil: { type: String, default: null },
  reminderMinutes: { type: Number, default: null },
  attendeeIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  link: { type: linkSchema, default: null },
  doneDays: { type: [String], default: [] },
  skippedDays: { type: [String], default: [] },
  deletedAt: { type: Date, default: null },
}, timestampOptions)

calendarEventSchema.index({ ownerId: 1, deletedAt: 1, startsAt: 1 })
calendarEventSchema.index({ attendeeIds: 1, deletedAt: 1, startsAt: 1 })

export const CalendarEvent = (mongoose.models.CalendarEvent as Model<CalendarEventRecord> | undefined)
  ?? mongoose.model<CalendarEventRecord>('CalendarEvent', calendarEventSchema)
