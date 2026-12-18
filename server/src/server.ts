import mongoose from 'mongoose'
import { createApp } from './app.ts'
import { User, Session, Project, Bug, Run } from './models.ts'

export async function start(uri: string, development = false, cleanup?: () => Promise<void>) {
  const port = development ? 4000 : Number(process.env.PORT ?? 4000)
  const origin = development ? 'http://localhost:5173' : process.env.APP_ORIGIN ?? 'http://localhost:' + port
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (!hello?.setName && hello?.msg !== 'isdbgrid') {
    throw new Error('Use a MongoDB replica set for ReCheck.')
  }
  await Promise.all([User.init(), Session.init(), Project.init(), Bug.init(), Run.init()])
  const app = createApp(new URL(origin).origin, !development)
  const server = app.listen(port, development ? '127.0.0.1' : '0.0.0.0', () => {
    console.log('ReCheck ready at', new URL(origin).origin)
  })
  async function stop() {
    server.close()
    await mongoose.disconnect()
    await cleanup?.()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}

if (import.meta.main) {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('Set MONGODB_URI or use npm run dev for a local database.')
  start(uri).catch(() => {
    console.error('Could not start ReCheck. Check APP_ORIGIN and the MongoDB replica set connection.')
    process.exit(1)
  })
}
