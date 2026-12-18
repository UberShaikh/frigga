import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { start } from './server.ts'

let database: MongoMemoryReplSet | undefined

async function stopLocal() {
  await database?.stop({ doCleanup: false, force: false })
}

try {
  let uri = process.env.MONGODB_URI
  if (!uri) {
    const dbPath = resolve('../.local/mongodb')
    await mkdir(dbPath, { recursive: true })
    database = await MongoMemoryReplSet.create({
      instanceOpts: [{ dbPath, port: 27147 }],
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    })
    uri = database.getUri('recheck')
  }
  await start(uri, true, stopLocal)
} catch (error) {
  console.error('Cannot start development API. Check MongoDB, port 27147 and .env configuration.',
    error instanceof Error ? error.name : 'Unknown')
  await stopLocal()
  process.exit(1)
}
