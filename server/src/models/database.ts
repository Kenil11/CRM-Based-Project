import mongoose from 'mongoose'

export function configureDatabaseClient() {
  // Route schemas accept filter values as primitives; clients never provide
  // MongoDB selector objects. Enabling sanitizeFilter here would wrap the
  // server's own $in/$regex/$text/range selectors in $eq and break them.
  mongoose.set('sanitizeFilter', false)
  mongoose.set('strictQuery', true)
}

export async function connectDatabase(uri: string) {
  configureDatabaseClient()
  await mongoose.connect(uri, { autoIndex: process.env.NODE_ENV !== 'production' })
}

export async function disconnectDatabase() {
  await mongoose.disconnect()
}

export { mongoose }
