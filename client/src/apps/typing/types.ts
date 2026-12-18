export const modes = ['time', 'words', 'quote', 'zen'] as const
export type Mode = typeof modes[number]
export interface Settings {
  mode: Mode
  seconds: number
  words: number
  punctuation: boolean
  numbers: boolean
  capitals: boolean
  difficulty: 'common' | 'medium' | 'hard'
  list: 'everyday' | 'technical'
  customText: string
  stopOnError: boolean
  blind: boolean
  noBackspace: boolean
}

export const defaultSettings: Settings = {
  mode: 'time', seconds: 30, words: 25, punctuation: false, numbers: false, capitals: false,
  difficulty: 'common', list: 'everyday', customText: '', stopOnError: false, blind: false, noBackspace: false,
}

export interface Metrics {
  wpm: number
  rawWpm: number
  accuracy: number
  consistency: number
  correct: number
  incorrect: number
  extra: number
  missed: number
  elapsedMs: number
  graph: number[]
}

export interface Result extends Metrics {
  id: string
  userId: string
  displayName: string
  mode: Mode
  settings: Settings
  createdAt: string
  personalBest: boolean
  custom: boolean
  source: 'solo' | 'race'
}

export interface Preset { id: string; name: string; settings: Settings }
export interface Attempt { attemptId: string; text: string; settings: Settings; seed: number }
export interface Submission { attemptId: string; elapsedMs: number; events: [number, string][] }

export interface Player {
  userId: string
  displayName: string
  ready: boolean
  connected: boolean
  rank: number
  progress: number
  wpm: number
  finished: boolean
  metrics: Metrics | null
}

export interface Room {
  code: string
  hostId: string
  settings: Settings
  players: Player[]
  phase: 'lobby' | 'countdown' | 'racing' | 'results'
  roundId: string
  startsAt: number | null
  endsAt: number | null
  seed: number
  text?: string
}

export type Entry = { type: 'create'; settings: Settings } | { type: 'join'; code: string }
export type Command =
  | Entry
  | { type: 'settings'; settings: Settings }
  | { type: 'ready'; ready: boolean }
  | { type: 'start' | 'rematch' | 'leave' }
  | { type: 'input'; roundId: string; seq: number; keys: string[] }

export type Message =
  | { type: 'state'; room: Room; serverNow: number; nextSeq: number; restoreKeys?: string[] }
  | { type: 'error'; code: string; message: string }
  | { type: 'left' }
