import { Hono } from 'hono'
import { z } from 'zod'
import { objectIdSchema, paginationSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, emptyBody, params, query } from '../core/validation.js'
import {
  createNamedVersion,
  exportDocumentBinary,
  getVersionPreview,
  listVersions,
  restoreVersion,
} from '../services/versions.service.js'

const documentParam = z.object({ documentId: objectIdSchema })
const versionParam = z.object({ documentId: objectIdSchema, versionId: objectIdSchema })

export const versionRoutes = new Hono<AppBindings>()

versionRoutes.get('/:documentId/versions', async (c) => {
  const actor = c.get('user')!
  const { documentId } = params(c, documentParam)
  const page = query(c, paginationSchema)
  return c.json(await listVersions(actor, documentId, page))
})

versionRoutes.post('/:documentId/versions', async (c) => {
  const actor = c.get('user')!
  const { documentId } = params(c, documentParam)
  const { name } = await body(c, z.object({ name: z.string().trim().min(1).max(100) }).strict())
  return c.json({ version: await createNamedVersion(actor, documentId, name) }, 201)
})

versionRoutes.get('/:documentId/versions/:versionId', async (c) => {
  const actor = c.get('user')!
  const { documentId, versionId } = params(c, versionParam)
  return c.json(await getVersionPreview(actor, documentId, versionId))
})

versionRoutes.post('/:documentId/versions/:versionId/restore', async (c) => {
  await emptyBody(c)
  const actor = c.get('user')!
  const { documentId, versionId } = params(c, versionParam)
  return c.json(await restoreVersion(actor, documentId, versionId))
})

versionRoutes.get('/:documentId/export', async (c) => {
  const actor = c.get('user')!
  const { documentId } = params(c, documentParam)
  const { format } = query(c, z.object({ format: z.enum(['docx', 'pdf']) }))
  const result = await exportDocumentBinary(actor, documentId, format)
  c.header('Content-Type', result.contentType)
  c.header('Content-Disposition', result.contentDisposition)
  return c.body(new Uint8Array(result.output))
})
