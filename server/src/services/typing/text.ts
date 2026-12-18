import type { Settings } from './settings.js'

const lists = {
  everyday: {
    common: `
      sun day light warm air walk step blue pen green sky see man way long make small kind book more
      than both tree life going hold stop help house come hand good write share might show food train
      meet paper room road river hill smile open find moon quiet wild build work play path little water
      clock garden town near spring bridge love move side night full right leave fast sound land still
      west point stone name new take look want read keep many story easy turn snow hear world friend
      paint rain start young field window hope fall fly clear great home feel need early ready bright
      table year people change deep free space heart door dream hard plan carry line song learn think
      wind cloud
    `.trim().split(/\s+/),
    medium: `
      gentle meadow lantern wander marble harbor velvet compass mountain journey orchard shelter memory
      silver weather blossom moment ribbon peaceful library distant village winter explore whisper
      orange rhythm sunlight pattern travel curious mirror horizon gather ocean caution believe shadow
      courage cheerful pocket basket forest station discover valley blanket summer balance season
      movement silence pavement evening
    `.trim().split(/\s+/),
    hard: `
      constellation labyrinth extraordinary quintessential buoyancy renaissance perseverance archaeology
      mischievous kaleidoscope equilibrium silhouette melancholy chandelier eucalyptus phosphorescent
      symphony circumstance enthusiastic architecture miscellaneous exaggerate curiosity orchestra
      camouflage conscientious encyclopedia independent thunderstorm bewilderment phenomenon
    `.trim().split(/\s+/),
  },
  technical: {
    common: `
      file tab code page save link form app data disk view loop path test byte type user key text mode
      tool host port menu list read write push pull size node web print name input logic sort find send
      line font sync query load click class token cache hash index log folder tree access scope event
      route
    `.trim().split(/\s+/),
    medium: `
      binary buffer request promise package server client console function browser latency syntax
      network variable version process storage string module database listener cluster cursor branch
      endpoint session component payload runtime context compiler keyword protocol element adapter
      template service interface monitor pipeline rendering
    `.trim().split(/\s+/),
    hard: `
      asynchronous polymorphism encapsulation orchestration serialization semaphore microarchitecture
      concurrency optimization interoperability authentication synchronization infrastructure
      instantiation implementation abstraction backpressure authorization immutability composition
      reconciliation observability virtualization consistency replication idempotency partitioning
      throughput dependency containerization
    `.trim().split(/\s+/),
  },
}

const quotes = [
  'A steady hand can turn a quiet afternoon into a page worth keeping.',
  'The trail curved past the last house, and the whole valley opened beneath us.',
  'When the rain stopped, every window in the street caught a different piece of sky.',
  'We drew the first map in pencil so that every new path would fit.',
  'A little patience gives an idea time to find the right words.',
  'Before sunrise, the station clock was the only thing moving on the platform.',
  'Take a minute to check the compass before you set out on a longer journey.',
  'We kept a notebook by the door for the questions we thought of on our walks.',
]

/** Reproducible, non-cryptographic PRNG. The server chooses each seed. */
export function generateText(settings: Settings, seed: number): string {
  if (settings.customText) return settings.customText
  if (settings.mode === 'zen') return ''
  let state = seed >>> 0
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
  if (settings.mode === 'quote') return quotes[Math.floor(next() * quotes.length)]!

  const list = lists[settings.list][settings.difficulty]
  // Even the shortest generated words cover the entire accepted typing window.
  const count = settings.mode === 'time' ? settings.seconds * 10 + 10 : settings.words
  const words: string[] = []
  let previous = -1
  for (let i = 0; i < count; i++) {
    let index = Math.floor(next() * list.length)
    if (index === previous) index = (index + 1) % list.length
    previous = index
    let word = list[index]!
    if (settings.capitals && (i === 0 || next() < 0.3)) word = word.charAt(0).toUpperCase() + word.slice(1)
    if (settings.numbers && (i === count - 1 || next() < 0.2)) word += Math.floor(next() * 100)
    if (settings.punctuation && (i === count - 1 || next() < 0.25)) word += ',.?!'[Math.floor(next() * 4)]
    words.push(word)
  }
  return words.join(' ')
}
