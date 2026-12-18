import { createHash } from 'node:crypto'
import { Types } from 'mongoose'
import { AppError, notFound } from '../../core/errors.js'
import type { AuthUser } from '../../core/types.js'
import { TypingResult, type TypingResultRecord } from '../../models/typing/result.js'
import { TypingPreset, type TypingPresetRecord } from '../../models/typing/preset.js'
import type { Metrics } from './metrics.js'
import type { Settings } from './settings.js'

type Stored = TypingResultRecord & { _id: Types.ObjectId }
const rank = { wpm: -1, accuracy: -1, _id: 1 } as const

function present(row: Stored, personalBest: boolean) {
  return {
    id: String(row._id), userId: String(row.userId), displayName: row.displayName,
    mode: row.mode, source: row.source, createdAt: row.createdAt.toISOString(),
    custom: row.custom, settings: { ...row.settings, customText: '' }, personalBest,
    correct: row.correct, incorrect: row.incorrect, extra: row.extra, missed: row.missed,
    wpm: row.wpm, rawWpm: row.rawWpm, accuracy: row.accuracy, consistency: row.consistency,
    elapsedMs: row.elapsedMs, graph: row.graph,
  }
}

export async function saveResult(
  user: Pick<AuthUser, 'id' | 'displayName'>,
  attemptId: string,
  settings: Settings,
  metrics: Metrics,
  source: 'solo' | 'race',
) {
  // Parsed settings have a stable key order and contain only effective options.
  const settingsKey = createHash('sha256').update(JSON.stringify(settings)).digest('hex')
  const userId = new Types.ObjectId(user.id)
  try {
    const row = await TypingResult.create({
      userId, displayName: user.displayName, source, attemptId, settingsKey, ...metrics,
      mode: settings.mode, custom: !!settings.customText, settings: { ...settings, customText: '' },
    })
    const best = await TypingResult.findOne({ userId, settingsKey }).sort(rank).select('_id').lean()
    return present(row, String(row._id) === String(best?._id))
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AppError('CONFLICT', 'Attempt already saved.')
    throw error
  }
}

export async function listHistory(userId: string, limit: number) {
  const owner = new Types.ObjectId(userId)
  const rows = await TypingResult.find({ userId: owner }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean()
  if (!rows.length) return []
  const bests = await TypingResult.aggregate<{ winner: Types.ObjectId }>([
    { $match: { userId: owner, settingsKey: { $in: rows.map(row => row.settingsKey) } } },
    { $sort: { settingsKey: 1, ...rank } },
    { $group: { _id: '$settingsKey', winner: { $first: '$_id' } } },
  ])
  const bestIds = new Set(bests.map(row => String(row.winner)))
  return rows.map(row => present(row, bestIds.has(String(row._id))))
}

export async function listBests(userId: string) {
  const rows = await TypingResult.aggregate<Stored>([
    { $match: { userId: new Types.ObjectId(userId) } },
    { $sort: { settingsKey: 1, ...rank } },
    { $group: { _id: '$settingsKey', best: { $first: '$$ROOT' } } },
    { $replaceWith: '$best' },
    { $sort: rank },
  ])
  return rows.map(row => present(row, true))
}

export async function leaderboard(filters: {
  mode?: Settings['mode']
  period: 'daily' | 'weekly' | 'all'
  limit: number
}) {
  if (filters.mode === 'zen') return []
  const days = filters.period === 'daily' ? 1 : 7
  const rows = await TypingResult.aggregate<Stored>([
    { $match: {
      mode: filters.mode ?? { $ne: 'zen' }, custom: false,
      ...(filters.period !== 'all' && { createdAt: { $gte: new Date(Date.now() - days * 86_400_000) } }),
    } },
    { $sort: rank },
    { $group: { _id: '$userId', best: { $first: '$$ROOT' } } },
    { $replaceWith: '$best' },
    { $sort: rank },
    { $limit: filters.limit },
  ])
  // A time-filtered top score is not necessarily a lifetime personal best.
  return rows.map(row => present(row, filters.period === 'all'))
}

function preset(row: TypingPresetRecord & { _id: Types.ObjectId }) {
  return { id: String(row._id), name: row.name, settings: row.settings }
}

export async function listPresets(userId: string) {
  const rows = await TypingPreset.find({ userId }).sort({ name: 1 }).lean()
  return rows.map(preset)
}

export async function savePreset(userId: string, name: string, settings: Settings) {
  const row = await TypingPreset.findOneAndUpdate(
    { userId, name }, { $set: { settings } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean()
  if (!row) throw new AppError('SERVICE_UNAVAILABLE', 'Could not save this preset.')
  return preset(row)
}

export async function deletePreset(userId: string, presetId: string) {
  const result = await TypingPreset.deleteOne({ userId, _id: presetId })
  if (!result.deletedCount) throw notFound('Preset not found.')
}
