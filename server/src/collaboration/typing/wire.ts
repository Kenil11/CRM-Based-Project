import { z } from 'zod'
import { keySchema, maxEvents, settingsSchema } from '../../services/typing/settings.js'

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), settings: settingsSchema }).strict(),
  z.object({ type: z.literal('join'), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/) }).strict(),
  z.object({ type: z.literal('settings'), settings: settingsSchema }).strict(),
  z.object({ type: z.literal('ready'), ready: z.boolean() }).strict(),
  z.object({ type: z.literal('start') }).strict(),
  z.object({
    type: z.literal('input'),
    roundId: z.string().max(64),
    seq: z.number().int().min(0).max(maxEvents),
    keys: z.array(keySchema).min(1).max(32),
  }).strict(),
  z.object({ type: z.literal('rematch') }).strict(),
  z.object({ type: z.literal('leave') }).strict(),
])

export type Command = z.infer<typeof commandSchema>
const messages = {
  INVALID_MESSAGE: 'Invalid race request.',
  INVALID_SETTINGS: 'Use a valid time, words or quote challenge for a race.',
  ROOM_NOT_FOUND: 'Room not found. Check the code and try again.',
  ROOM_FULL: 'This room is full.',
  ROUND_ACTIVE: 'A round is already in progress. Join after a rematch.',
  FORBIDDEN: 'Only the host can do this.',
  NOT_READY: 'At least two people must be connected and everyone must be ready.',
  BAD_PHASE: 'This action is unavailable at this stage of the race.',
  ALREADY_JOINED: 'Leave your current room first.',
  BAD_SEQUENCE: 'These keys are out of order or belong to another round.',
  TOO_FAST: 'This input exceeded the race speed limit.',
  RATE_LIMITED: 'Too many requests. Please slow down.',
  IDLE: 'You left the room due to inactivity.',
  SAVE_FAILED: 'Your race result could not be saved.',
}

export type Failure = keyof typeof messages

export function failure(code: Failure) {
  return { type: 'error', code, message: messages[code] }
}
