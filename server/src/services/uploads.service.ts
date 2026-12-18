import { randomUUID } from 'node:crypto'
import { v2 as cloudinary } from 'cloudinary'
import { env } from '../config/env.js'
import { AppError } from '../core/errors.js'
import type { AuthUser } from '../core/types.js'
import { getDocumentFor, getNoteFor } from './resources.js'

const mimeFormats: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export async function signImageUpload(
  actor: AuthUser,
  input: {
    resourceType: 'document' | 'note'
    resourceId: string
    fileName: string
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
    size: number
  },
) {
  if (actor.role === 'viewer') {
    throw new AppError('FORBIDDEN', 'Viewers cannot upload images.')
  }
  if (input.resourceType === 'document') {
    await getDocumentFor(actor, input.resourceId, 'edit')
  } else {
    await getNoteFor(actor, input.resourceId, 'edit')
  }
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Image uploads are not configured.')
  }

  const timestamp = Math.floor(Date.now() / 1000)
  const folder = `northstar/${env.NODE_ENV}/${input.resourceType}s/${input.resourceId}`
  const publicId = randomUUID()
  const signParams = {
    timestamp,
    folder,
    public_id: publicId,
    allowed_formats: 'jpg,jpeg,png,webp,gif',
    max_bytes: 10_485_760,
  }
  const signature = cloudinary.utils.api_sign_request(signParams, env.CLOUDINARY_API_SECRET)

  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    timestamp,
    signature,
    folder,
    publicId,
    resourceType: 'image',
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
    maxBytes: 10_485_760,
    expectedFormat: mimeFormats[input.mimeType],
  }
}
