import type { Settings } from './types'

export function ruleLabels(s: Settings) {
  const generated = s.mode === 'time' || s.mode === 'words'
  return [
    generated && s.list === 'technical' && 'Technical',
    generated && s.difficulty !== 'common' && (s.difficulty === 'hard' ? 'Hard' : 'Medium'),
    generated && s.punctuation && 'Punctuation',
    generated && s.numbers && 'Numbers',
    generated && s.capitals && 'Capitals',
    s.mode !== 'zen' && s.stopOnError && 'Stop on error',
    s.mode !== 'zen' && s.blind && 'Blind mode',
    s.noBackspace && 'No backspace',
  ].filter(Boolean).join(' · ')
}

export function settingsLabel(s: Settings, custom = !!s.customText) {
  const labels = { time: s.seconds + 's', words: s.words + ' words', quote: custom ? 'Custom text' : 'Quote', zen: 'Zen' }
  return [labels[s.mode], ruleLabels(s)].filter(Boolean).join(' · ')
}
