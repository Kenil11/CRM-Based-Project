import { Hono } from 'hono'
import { z } from 'zod'
import { objectIdSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body } from '../core/validation.js'
import { signImageUpload } from '../services/uploads.service.js'

const signUploadSchema = z.object({
  resourceType: z.enum(['document', 'note']),
  resourceId: objectIdSchema,
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  size: z.number().int().min(1).max(10_485_760),
}).strict()

export const uploadRoutes = new Hono<AppBindings>()

uploadRoutes.post('/sign', async (c) => {
  const actor = c.get('user')!
  const input = await body(c, signUploadSchema)
  return c.json({ upload: await signImageUpload(actor, input) })
})
