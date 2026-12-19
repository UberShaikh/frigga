import mongoose from 'mongoose'
import { isIP } from 'node:net'
import { once } from 'node:events'
import { createApp } from './app.ts'
import { User, Session, Project, Bug, Run } from './models.ts'

export function publicOrigin(env: NodeJS.ProcessEnv, port: number) {
  const address = env.APP_ORIGIN ?? env.RENDER_EXTERNAL_URL ?? 'http://localhost:' + port
  const url = new URL(address)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash || (env.RENDER === 'true' && url.protocol !== 'https:')) {
    throw new Error('Invalid application origin.')
  }
  return url.origin
}

export async function start(uri: string, development = false, cleanup?: () => Promise<void>) {
  const port = development ? 4000 : Number(process.env.PORT ?? 4000)
  const origin = development ? 'http://localhost:5173' : publicOrigin(process.env, port)
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (!hello?.setName && hello?.msg !== 'isdbgrid') {
    throw new Error('Use a MongoDB replica set for ReCheck.')
  }
  await Promise.all([User.init(), Session.init(), Project.init(), Bug.init(), Run.init()])
  const proxies = development ? [] : (process.env.TRUSTED_PROXY_IPS ?? '').split(',').map(ip => ip.trim()).filter(Boolean)
  if (proxies.some(ip => !isIP(ip))) throw new Error('TRUSTED_PROXY_IPS must contain IP addresses.')
  const app = createApp(origin, !development, proxies)
  const server = app.listen(port, development ? '127.0.0.1' : '0.0.0.0')
  await once(server, 'listening')
  console.log('ReCheck ready at', origin)
  async function stop() {
    await new Promise<void>(resolve => server.close(() => resolve()))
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
    console.error('Could not start ReCheck. Check PORT, APP_ORIGIN, TRUSTED_PROXY_IPS and the MongoDB replica set.')
    process.exit(1)
  })
}
