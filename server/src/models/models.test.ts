import { describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import { configureDatabaseClient } from './database.js'
import { Document } from './document.js'
import { DocumentVersion } from './document-version.js'
import { Note } from './note.js'
import { User } from './user.js'
import { YDocumentState } from './y-document-state.js'

const ownerId = '507f1f77bcf86cd799439011'

describe('independently importable Mongoose models', () => {
  it('validates a complete user and rejects an invalid company role', async () => {
    const valid = new User({
      email: '  Editor@Example.Test  ',
      passwordHash: 'not-a-plain-text-password',
      displayName: 'Editor',
      role: 'editor',
    })
    await expect(valid.validate()).resolves.toBeUndefined()
    expect(valid.email).toBe('editor@example.test')

    const invalid = new User({
      email: 'invalid@example.test',
      passwordHash: 'hash',
      displayName: 'Invalid',
      role: 'super-admin',
    })
    await expect(invalid.validate()).rejects.toThrow(/role/)
  })

  it('casts email $in and $regex queries without applying document setters to operator objects', () => {
    const inFilter = User.find({ email: { $in: ['admin@northstar.test', 'editor@northstar.test'] } }).cast(User)
    expect(inFilter).toEqual({ email: { $in: ['admin@northstar.test', 'editor@northstar.test'] } })

    const regexFilter = User.find({ email: { $regex: 'northstar', $options: 'i' } }).cast(User)
    expect(regexFilter).toEqual({ email: { $regex: 'northstar', $options: 'i' } })

    const directoryFilter = User.find({ displayName: { $regex: 'admin', $options: 'i' } }).cast(User)
    expect(directoryFilter).toEqual({ displayName: { $regex: 'admin', $options: 'i' } })
  })

  it('disables global filter sanitization so server-authored selectors survive execution', () => {
    const emails = ['admin@northstar.test', 'editor@northstar.test']
    const sanitized = { email: { $in: emails } }

    mongoose.set('sanitizeFilter', true)
    mongoose.sanitizeFilter(sanitized)
    expect(sanitized).toEqual({ email: { $eq: { $in: emails } } })

    configureDatabaseClient()
    expect(mongoose.get('sanitizeFilter')).toBe(false)
    expect(mongoose.get('strictQuery')).toBe(true)

    const configuredFilter = User.find({ email: { $in: emails } }).cast(User)
    expect(configuredFilter).toEqual({ email: { $in: emails } })
  })

  it('validates document shares and page size without a database connection', async () => {
    const document = new Document({
      title: 'Planning brief',
      ownerId,
      pageSize: 'a4',
      shares: [{ userId: '507f191e810c19729de860ea', permission: 'viewer' }],
    })
    await expect(document.validate()).resolves.toBeUndefined()

    document.pageSize = 'legal' as never
    await expect(document.validate()).rejects.toThrow(/pageSize/)
  })

  it('validates note colors and constrained stored image metadata', async () => {
    const note = new Note({
      ownerId,
      content: { type: 'doc', content: [] },
      rank: '0000000000000001',
      color: 'yellow',
      images: [{ secureUrl: 'https://res.cloudinary.com/demo/image/upload/a.png', publicId: 'a', width: 10, height: 20, alt: 'Diagram' }],
    })
    await expect(note.validate()).resolves.toBeUndefined()

    note.color = 'black' as never
    await expect(note.validate()).rejects.toThrow(/color/)
  })

  it('exposes the persistence indexes required by collaboration and versions', () => {
    expect(YDocumentState.schema.indexes()).toEqual(expect.arrayContaining([
      expect.arrayContaining([{ documentId: 1 }]),
    ]))
    expect(DocumentVersion.schema.indexes()).toEqual(expect.arrayContaining([
      [{ documentId: 1, sequence: 1 }, expect.objectContaining({ unique: true })],
    ]))
  })
})
