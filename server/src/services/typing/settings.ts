import { z } from 'zod'

export const modeSchema = z.enum(['time', 'words', 'quote', 'zen'])
export const maxElapsedMs = 30 * 60_000
export const maxEvents = 30_000
export const keySchema = z.string().max(9).refine(
  key => key === 'Backspace' || key === ' ' || /^[^\p{Cc}\p{Cs}\s]$/u.test(key),
  'Expected a printable character or Backspace.',
)

export const settingsSchema = z.object({
  mode: modeSchema.default('time'),
  seconds: z.number().int().min(5).max(300).default(30),
  words: z.number().int().min(1).max(500).default(25),
  punctuation: z.boolean().default(false),
  numbers: z.boolean().default(false),
  capitals: z.boolean().default(false),
  difficulty: z.enum(['common', 'medium', 'hard']).default('common'),
  list: z.enum(['everyday', 'technical']).default('everyday'),
  customText: z.string().max(2000).refine(
    text => !text || (text.trim() !== '' && !/[\p{Cs}\x00-\x08\x0e-\x1f\x7f-\x9f]/u.test(text)),
    'Enter a nonempty target without control characters.',
  ).default(''),
  stopOnError: z.boolean().default(false),
  blind: z.boolean().default(false),
  noBackspace: z.boolean().default(false),
}).strict().transform(input => {
  const customText = input.customText.trim().replace(/\s+/gu, ' ')
  const mode = customText ? 'quote' : input.mode
  const generated = mode === 'time' || mode === 'words'
  return {
    ...input, mode, customText,
    seconds: mode === 'time' ? input.seconds : 30,
    words: mode === 'words' ? input.words : 25,
    punctuation: generated && input.punctuation,
    numbers: generated && input.numbers,
    capitals: generated && input.capitals,
    list: generated ? input.list : 'everyday' as const,
    difficulty: generated ? input.difficulty : 'common' as const,
    stopOnError: mode !== 'zen' && input.stopOnError,
    blind: mode !== 'zen' && input.blind,
  }
})

export type Settings = z.infer<typeof settingsSchema>
export type KeyEvent = [atMs: number, key: string]
