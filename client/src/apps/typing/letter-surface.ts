import type { TypingEngine } from './engine'

// Each word owns a span per character. Advance the window in chunks to bound
// DOM size even for a five-minute target. React owns the surrounding controls.
export function createSurface(engine: TypingEngine, text: HTMLElement, caret: HTMLElement) {
  let first = 0
  let end = 0
  let frame = 0
  let lastTop = -1
  const wordNode = (i: number) => text.children[i - first] as HTMLElement

  function draw(node: HTMLElement, i: number, j: number) {
    const char = engine.words[i][j] ?? engine.typed[i]?.[j]
    const current = node.children[j] as HTMLElement | undefined
    if (char === undefined) {
      current?.remove()
      return
    }
    const letter = current ?? document.createElement('span')
    const state = engine.state(i, j)
    letter.textContent = char
    letter.dataset.state = engine.settings.blind && state !== 'pending' ? 'correct' : state
    if (!current) node.appendChild(letter)
  }

  function windowWords() {
    first = Math.max(0, engine.index - 24)
    end = Math.min(engine.words.length, first + 112)
    const fragment = document.createDocumentFragment()
    for (let i = first; i < end; i++) {
      const node = document.createElement('span')
      node.className = 'typing-word'
      const count = Math.max(engine.words[i].length, engine.typed[i]?.length ?? 0)
      for (let j = 0; j < count; j++) draw(node, i, j)
      fragment.appendChild(node)
    }
    text.replaceChildren(fragment)
  }

  function move() {
    frame = 0
    const word = wordNode(engine.index)
    const offset = engine.current.length
    const next = word.children[offset] as HTMLElement | undefined
    const prev = word.children[offset - 1] as HTMLElement | undefined
    const left = next?.offsetLeft ?? (prev ? prev.offsetLeft + prev.offsetWidth : 0)
    const top = word.offsetTop + ((next ?? prev)?.offsetTop ?? 0)
    const line = parseFloat(getComputedStyle(text).lineHeight) || 40
    const scroll = Math.max(0, top - line)
    text.style.transform = 'translateY(' + -scroll + 'px)'
    caret.style.transitionDuration = top === lastTop ? '' : '0ms'
    caret.style.transform = 'translate(' + (word.offsetLeft + left) + 'px,' + (top - scroll) + 'px)'
    lastTop = top
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(move)
  }

  windowWords()
  move()
  const observer = new ResizeObserver(schedule)
  observer.observe(text)
  return {
    update(i: number, offset: number) {
      if (engine.index + 40 >= end && end < engine.words.length) windowWords()
      else if (i !== engine.index) {
        for (let j = offset; j < engine.words[i].length; j++) draw(wordNode(i), i, j)
      } else draw(wordNode(i), i, Math.min(offset, engine.current.length))
      caret.classList.toggle('typing-rejected', engine.rejected && !engine.settings.blind)
      schedule()
    },
    destroy() {
      observer.disconnect()
      cancelAnimationFrame(frame)
    },
  }
}
