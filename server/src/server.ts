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

// Driver messages can contain credentials. Only emit fixed diagnostic text.
export function startupHint(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  if (code === 18 || (code === 8000 && error instanceof Error && /auth/i.test(error.message))) {
    return 'Check the Atlas database user, password and URI encoding.'
  }
  if (code === 13) return 'Check database permissions for the selected database.'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA') {
    return 'DNS lookup failed. Check the cluster hostname and cluster status.'
  }
  if (code === 'EADDRINUSE') return 'The HTTP port is in use.'
  if (error instanceof Error) {
    if (error.name === 'MongoParseError') return 'Check the format of MONGODB_URI.'
    if (error.name === 'MongooseServerSelectionError' || error.name === 'MongoServerSelectionError') {
      return 'No MongoDB server selected. Check Atlas IP access, cluster availability and TLS connectivity.'
    }
  }
  return 'Check the configuration for this step.'
}

export async function start(uri: string, development = false, cleanup?: () => Promise<void>) {
  console.log('Checking PORT, APP_ORIGIN and TRUSTED_PROXY_IPS')
  const port = development ? 4000 : Number(process.env.PORT ?? 4000)
  const origin = development ? 'http://localhost:5173' : publicOrigin(process.env, port)
  const proxies = development ? [] : (process.env.TRUSTED_PROXY_IPS ?? '').split(',').map(ip => ip.trim()).filter(Boolean)
  if (proxies.some(ip => !isIP(ip))) throw new Error('TRUSTED_PROXY_IPS must contain IP addresses.')
  console.log('Connecting to MongoDB')
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  console.log('Checking MongoDB replica set')
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (!hello?.setName && hello?.msg !== 'isdbgrid') {
    throw new Error('Use a MongoDB replica set for ReCheck.')
  }
  console.log('Initializing collections and indexes')
  await Promise.all([User.init(), Session.init(), Project.init(), Bug.init(), Run.init()])
  console.log('Starting HTTP listener')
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
  start(uri).catch((error: unknown) => {
    console.error('Could not start ReCheck.', startupHint(error))
    process.exit(1)
  })
}
