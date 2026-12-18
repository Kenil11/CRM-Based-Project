type Key = [code: string, label: string, width?: number]

function row(letters: string): Key[] {
  return [...letters].map(letter => [(/[0-9]/.test(letter) ? 'Digit' : 'Key') + letter, letter])
}

const layout: Key[][] = [
  [['Escape', 'esc'], ...row('1234567890'), ['Minus', '–'], ['Equal', '='], ['Backspace', '⌫', 2]],
  [['Tab', '⇥', 1.5], ...row('QWERTYUIOP'), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
  [['CapsLock', '⇪', 1.75], ...row('ASDFGHJKL'), ['Semicolon', ';'], ['Quote', "'"], ['Enter', '↵', 2.25]],
  [['ShiftLeft', '⇧', 2.25], ...row('ZXCVBNM'), ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', '⇧', 2.75]],
  [['ControlLeft', 'ctl', 1.25], ['MetaLeft', '⌘', 1.25], ['AltLeft', 'alt', 1.25], ['Space', '✦', 6.25],
    ['AltRight', 'alt'], ['ArrowLeft', '←'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowRight', '→']],
]

// Position in 20-unit key pitches. Shared by SVG, the label overlay and the WebGL mesh.
export const keys = layout.flatMap((line, rowIndex) => {
  let left = 0
  return line.map(([code, label, width = 1]) => {
    const x = left
    left += width * 20
    const tone: 'accent' | 'function' | 'normal' = ['Enter', 'Space', 'Escape'].includes(code) ? 'accent' : width > 1 ? 'function' : 'normal'
    return { code, label, x: x + 1, y: rowIndex * 20 + 1, width: width * 20 - 2, tone }
  })
})

const lookup = new Map<string, number>()
keys.forEach(({ code, label }, index) => {
  lookup.set(code, index)
  lookup.set(label, index)
})

const shifted: Record<string, string> = {
  ' ': 'Space', '-': 'Minus', '_': 'Minus', '+': 'Equal', '{': 'BracketLeft', '}': 'BracketRight',
  '|': 'Backslash', ':': 'Semicolon', '"': 'Quote', '<': 'Comma', '>': 'Period', '?': 'Slash',
  ...Object.fromEntries([...'!@#$%^&*()'].map((symbol, index) => [symbol, String((index + 1) % 10)])),
}

export function keyIndex(code: string) {
  return lookup.get(code.length === 1 ? shifted[code] ?? code.toUpperCase() : code)
}
