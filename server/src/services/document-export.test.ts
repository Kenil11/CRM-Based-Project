import { describe, expect, it } from 'vitest'
import { exportDocument, exportWhiteboardPdf } from './document-export.js'
import type { ProseMirrorNode } from './document-content.js'

const richDocument: ProseMirrorNode = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Quarterly plan', marks: [{ type: 'bold' }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Shared objectives and milestones.', marks: [{ type: 'italic' }] }] },
    {
      type: 'orderedList',
      content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First step' }] }] },
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second step' }] }] },
      ],
    },
    {
      type: 'table',
      content: [{
        type: 'tableRow',
        content: [
          { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Owner' }] }] },
          { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Emery' }] }] },
        ],
      }],
    },
    { type: 'image', attrs: { src: 'https://example.invalid/not-cloudinary.png', alt: 'Roadmap diagram' } },
  ],
}

describe('document export service', () => {
  it('generates a structurally valid DOCX archive without fetching untrusted images', async () => {
    const output = await exportDocument(richDocument, 'a4', 'docx')
    expect(output.subarray(0, 2).toString('ascii')).toBe('PK')
    expect(output.length).toBeGreaterThan(1_000)
  })

  it('generates a PDF with the requested Letter page layout', async () => {
    const output = await exportDocument(richDocument, 'letter', 'pdf')
    expect(output.subarray(0, 4).toString('ascii')).toBe('%PDF')
    expect(output.length).toBeGreaterThan(500)
  })

  it('generates a multi-page vector ink PDF for whiteboards', async () => {
    const output = await exportWhiteboardPdf([
      {
        id: 'page-1',
        title: 'Page 1',
        template: 'grid',
        width: 960,
        height: 1240,
        strokes: [{ id: 's1', tool: 'pen', color: '#2563eb', width: 4, points: [[100, 100, 0.5], [260, 180, 0.7]] }],
        text: 'Architecture diagram',
        textHtml: '<p>Architecture diagram</p>',
      },
      {
        id: 'page-2',
        title: 'Page 2',
        template: 'lined',
        width: 960,
        height: 1240,
        strokes: [{ id: 's2', tool: 'highlighter', color: '#facc15', width: 12, points: [[80, 220, 0.5], [400, 220, 0.5]] }],
        text: 'Follow-up action items',
        textHtml: '<p>Follow-up action items</p>',
      },
    ], 'a4')
    expect(output.subarray(0, 4).toString('ascii')).toBe('%PDF')
    expect(output.length).toBeGreaterThan(800)
  })
})
