import { Extension } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: { setFontSize: (size: string) => ReturnType; unsetFontSize: () => ReturnType }
  }
}

export const FontSize = Extension.create({
  name: 'fontSize',
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (element) => element.style.fontSize || null,
          renderHTML: (attributes) => attributes.fontSize ? { style: `font-size: ${String(attributes.fontSize)}` } : {},
        },
      },
    }]
  },
  addCommands() {
    return {
      setFontSize: (fontSize) => ({ chain }) => chain().setMark('textStyle', { fontSize }).run(),
      unsetFontSize: () => ({ chain }) => chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    }
  },
})

export const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element) => element.getAttribute('src') ?? element.getAttribute('data-secure-url'),
        renderHTML: (attributes) => {
          const url = String(attributes.src ?? attributes.secureUrl ?? '')
          return url ? { src: url } : {}
        },
      },
      secureUrl: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-secure-url') ?? element.getAttribute('src'),
        renderHTML: (attributes) => {
          const url = String(attributes.secureUrl ?? attributes.src ?? '')
          return url ? { 'data-secure-url': url } : {}
        },
      },
      alt: {
        default: '',
        parseHTML: (element) => element.getAttribute('alt') ?? '',
        renderHTML: (attributes) => ({ alt: String(attributes.alt ?? '') }),
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const attr = element.getAttribute('width') ?? (element.style.width.replace('px', '') || null)
          return attr ? Number(attr) : null
        },
        renderHTML: (attributes) => attributes.width
          ? { width: String(attributes.width), style: `width:${String(attributes.width)}px;max-width:100%;height:auto` }
          : {},
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const attr = element.getAttribute('height')
          return attr ? Number(attr) : null
        },
        renderHTML: (attributes) => attributes.height ? { height: String(attributes.height) } : {},
      },
      publicId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-public-id'),
        renderHTML: (attributes) => attributes.publicId ? { 'data-public-id': String(attributes.publicId) } : {},
      },
    }
  },
})

export interface CommentHighlightRange {
  id: string
  from: number
  to: number
  active?: boolean
}

export const commentHighlightPluginKey = new PluginKey<DecorationSet>('commentHighlights')

export function createCommentHighlightExtension(onSelectThread?: (threadId: string) => void) {
  return Extension.create({
    name: 'commentHighlight',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: commentHighlightPluginKey,
          state: {
            init: () => DecorationSet.empty,
            apply(transaction, oldSet) {
              const nextRanges = transaction.getMeta(commentHighlightPluginKey) as CommentHighlightRange[] | undefined
              if (nextRanges) {
                const maxPos = transaction.doc.content.size
                const decorations = nextRanges
                  .filter((range) => range.from >= 1 && range.to > range.from && range.to <= maxPos)
                  .map((range) => Decoration.inline(range.from, range.to, {
                    class: range.active ? 'comment-anchor comment-anchor-active' : 'comment-anchor',
                    'data-comment-thread': range.id,
                  }))
                return DecorationSet.create(transaction.doc, decorations)
              }
              return transaction.docChanged ? oldSet.map(transaction.mapping, transaction.doc) : oldSet
            },
          },
          props: {
            decorations(state) {
              return commentHighlightPluginKey.getState(state)
            },
            handleDOMEvents: {
              click(_view, event) {
                const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-comment-thread]')
                const threadId = target?.dataset.commentThread
                if (threadId && onSelectThread) {
                  onSelectThread(threadId)
                }
                return false
              },
            },
          },
        }),
      ]
    },
  })
}
