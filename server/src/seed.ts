import { hash } from 'bcryptjs'
import { createHash } from 'node:crypto'
import * as Y from 'yjs'
import { env } from './config/env.js'
import { CalendarEvent } from './models/calendar-event.js'
import { CommentMessage } from './models/comment-message.js'
import { CommentThread } from './models/comment-thread.js'
import { connectDatabase, disconnectDatabase } from './models/database.js'
import { Document } from './models/document.js'
import { DocumentActivity } from './models/document-activity.js'
import { DocumentVersion } from './models/document-version.js'
import { Note } from './models/note.js'
import { Notification } from './models/notification.js'
import { Spreadsheet } from './models/spreadsheet.js'
import { User } from './models/user.js'
import { YDocumentState } from './models/y-document-state.js'
import { emptyTiptapDocument } from './core/schemas.js'

if (env.NODE_ENV === 'production') throw new Error('The development seed is disabled in production.')
if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required in server/.env before seeding.')

const credentials = {
  admin: { email: 'admin@northstar.test', password: 'AdminWorkspace!1', displayName: 'Avery Admin', role: 'admin' },
  editor: { email: 'editor@northstar.test', password: 'EditorWorkspace!1', displayName: 'Emery Editor', role: 'editor' },
  viewer: { email: 'viewer@northstar.test', password: 'ViewerWorkspace!1', displayName: 'Val Viewer', role: 'viewer' },
} as const

await connectDatabase(env.MONGODB_URI)
try {
  const emails = Object.values(credentials).map((value) => value.email)
  const previous = await User.find({ email: { $in: emails } }).select('_id').lean(); const previousIds = previous.map((user) => user._id)
  const previousDocs = await Document.find({ ownerId: { $in: previousIds } }).select('_id').lean(); const previousDocIds = previousDocs.map((doc) => doc._id)
  const previousThreads = await CommentThread.find({ documentId: { $in: previousDocIds } }).select('_id').lean()
  await Promise.all([
    CommentMessage.deleteMany({ threadId: { $in: previousThreads.map((thread) => thread._id) } }), CommentThread.deleteMany({ documentId: { $in: previousDocIds } }),
    DocumentVersion.deleteMany({ documentId: { $in: previousDocIds } }), YDocumentState.deleteMany({ documentId: { $in: previousDocIds } }), DocumentActivity.deleteMany({ $or: [{ documentId: { $in: previousDocIds } }, { userId: { $in: previousIds } }] }),
    Document.deleteMany({ ownerId: { $in: previousIds } }), Note.deleteMany({ ownerId: { $in: previousIds } }), Spreadsheet.deleteMany({ ownerId: { $in: previousIds } }), CalendarEvent.deleteMany({ ownerId: { $in: previousIds } }), Notification.deleteMany({ $or: [{ userId: { $in: previousIds } }, { actorId: { $in: previousIds } }] }), User.deleteMany({ email: { $in: emails } }),
  ])
  const passwordHashes = await Promise.all(Object.values(credentials).map((value) => hash(value.password, env.BCRYPT_ROUNDS)))
  const [admin, editor, viewer] = await User.create(Object.values(credentials).map((value, index) => ({ email: value.email, displayName: value.displayName, role: value.role, passwordHash: passwordHashes[index], isActive: true })))
  if (!admin || !editor || !viewer) throw new Error('Seed users could not be created.')
  const document = await Document.create({ title: 'Quarterly planning brief', ownerId: editor._id, pageSize: 'a4', shares: [{ userId: viewer._id, permission: 'viewer' }], contentText: 'Northstar quarterly planning brief with shared objectives and milestones.' })
  const ydoc = new Y.Doc(); const paragraph = new Y.XmlElement('paragraph'); const paragraphText = new Y.XmlText()
  paragraphText.insert(0, 'Northstar quarterly planning brief with shared objectives and milestones.'); paragraph.insert(0, [paragraphText]); ydoc.getXmlFragment('default').insert(0, [paragraph])
  const state = Buffer.from(Y.encodeStateAsUpdate(ydoc)); const contentHash = createHash('sha256').update(state).digest('hex')
  await YDocumentState.create({ documentId: document._id, state, stateVector: Buffer.from(Y.encodeStateVector(ydoc)), contentHash, byteLength: state.length })
  await DocumentVersion.create({ documentId: document._id, sequence: 1, kind: 'named', name: 'Approved outline', createdBy: editor._id, yState: state, previewHtml: '<p>Northstar quarterly planning brief with shared objectives and milestones.</p>', contentHash, wordCount: 9 })
  const thread = await CommentThread.create({ documentId: document._id, anchor: { startRelativePosition: Buffer.from('start').toString('base64'), endRelativePosition: Buffer.from('end').toString('base64'), quote: 'shared objectives' }, createdBy: viewer._id })
  await CommentMessage.create({ threadId: thread._id, authorId: viewer._id, body: 'Could we add an owner for each objective?', mentionUserIds: [editor._id] })
  await DocumentActivity.create({ documentId: document._id, userId: editor._id, lastOpenedAt: new Date() })
  const note = await Note.create({ ownerId: editor._id, content: { ...emptyTiptapDocument, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Prepare the customer review deck' }] }] }, plainText: 'Prepare the customer review deck', color: 'yellow', isPinned: true, rank: '0000000000001000', revision: 0, shares: [{ userId: viewer._id, permission: 'viewer' }], images: [] })
  await Spreadsheet.create({
    title: 'Q4 Budget Tracker',
    ownerId: editor._id,
    columns: 8,
    rows: 20,
    shares: [{ userId: viewer._id, permission: 'viewer' }],
    cells: {
      A1: { raw: 'Category', bold: true },
      B1: { raw: 'Budget', bold: true, align: 'right' },
      C1: { raw: 'Actual', bold: true, align: 'right' },
      A2: { raw: 'Engineering' },
      B2: { raw: '42000', align: 'right', format: 'currency' },
      C2: { raw: '39800', align: 'right', format: 'currency' },
      A3: { raw: 'Design' },
      B3: { raw: '18500', align: 'right', format: 'currency' },
      C3: { raw: '18200', align: 'right', format: 'currency' },
      A4: { raw: 'Total', bold: true },
      B4: { raw: '=SUM(B2:B3)', bold: true, align: 'right', format: 'currency' },
      C4: { raw: '=SUM(C2:C3)', bold: true, align: 'right', format: 'currency' },
    },
  })
  const whiteboard = await Document.create({
    title: 'Product Sketchpad',
    kind: 'whiteboard',
    ownerId: editor._id,
    pageSize: 'a4',
    shares: [{ userId: viewer._id, permission: 'viewer' }],
    contentText: 'System sketch and tablet sprint notes',
  })
  const boardDoc = new Y.Doc()
  const pageOrder = boardDoc.getArray<string>('inkPageOrder')
  const pageMeta = boardDoc.getMap<Record<string, unknown>>('inkPageMeta')
  pageOrder.push(['page-1', 'page-2'])
  pageMeta.set('page-1', { id: 'page-1', title: 'Architecture Sketch', template: 'grid', width: 960, height: 1240 })
  pageMeta.set('page-2', { id: 'page-2', title: 'Sprint Notes', template: 'lined', width: 960, height: 1240 })
  boardDoc.getArray('inkStrokes:page-1').push([
    {
      id: 'seed-stroke-1',
      tool: 'pen',
      color: '#4f46e5',
      width: 4,
      points: [[160, 220, 0.5], [420, 220, 0.6], [420, 340, 0.6], [160, 340, 0.5], [160, 220, 0.5]],
    },
    {
      id: 'seed-stroke-2',
      tool: 'highlighter',
      color: '#facc15',
      width: 14,
      points: [[180, 280, 0.5], [390, 280, 0.5]],
    },
  ])
  const p1Title = new Y.XmlElement('paragraph')
  const p1Text = new Y.XmlText()
  p1Text.insert(0, 'Hocuspocus + Yjs multi-page digital ink notebook')
  p1Title.insert(0, [p1Text])
  boardDoc.getXmlFragment('pageText:page-1').insert(0, [p1Title])
  const boardState = Buffer.from(Y.encodeStateAsUpdate(boardDoc))
  await YDocumentState.create({
    documentId: whiteboard._id,
    state: boardState,
    stateVector: Buffer.from(Y.encodeStateVector(boardDoc)),
    contentHash: createHash('sha256').update(boardState).digest('hex'),
    byteLength: boardState.length,
  })
  const today = (hour: number, minute = 0) => { const date = new Date(); date.setHours(hour, minute, 0, 0); return date }
  const standup = await CalendarEvent.create({ ownerId: editor._id, title: 'Team standup', startsAt: today(9, 30), endsAt: today(10), color: 'blue', repeat: 'weekdays', reminderMinutes: 10, attendeeIds: [admin._id, viewer._id] })
  await CalendarEvent.create([
    { ownerId: editor._id, title: 'Review the planning brief', startsAt: today(11), endsAt: today(12), color: 'yellow', link: { type: 'document', id: document._id } },
    { ownerId: admin._id, title: 'Plan the week', startsAt: today(14), endsAt: today(15), color: 'green' },
  ])
  await Notification.create([
    { userId: viewer._id, type: 'share', actorId: editor._id, resourceType: 'event', resourceId: standup._id, payload: { title: standup.title } },
    { userId: viewer._id, type: 'share', actorId: editor._id, resourceType: 'document', resourceId: document._id, payload: { title: document.title } },
    { userId: editor._id, type: 'mention', actorId: viewer._id, resourceType: 'document', resourceId: document._id, commentThreadId: thread._id, payload: { title: document.title } },
    { userId: viewer._id, type: 'share', actorId: editor._id, resourceType: 'note', resourceId: note._id, payload: { title: null } },
  ])
  process.stdout.write(`Seed complete. Development accounts:\n${Object.values(credentials).map((value) => `${value.role}: ${value.email} / ${value.password}`).join('\n')}\n`)
} finally { await disconnectDatabase() }
