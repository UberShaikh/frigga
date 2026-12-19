import express from 'express'
import mongoose from 'mongoose'
import { fileURLToPath } from 'node:url'
import { authRouter, requireUser } from './auth.ts'
import { HttpError, notFound, sendError } from './http.ts'
import { projects } from './projects.ts'

export function createApp(origin: string, serveClient = false, trustedProxies: string[] = []) {
  const app = express()
  if (trustedProxies.length) app.set('trust proxy', trustedProxies)
  app.disable('x-powered-by')
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (req.get('Origin') !== origin) {
        throw new HttpError(403, 'ORIGIN', 'Open ReCheck at its configured address and try again.')
      }
      if (req.headers['content-length'] !== '0' && !req.is('application/json')) {
        throw new HttpError(415, 'CONTENT_TYPE', 'Use a JSON request body.')
      }
    }
    next()
  })
  app.use('/api', express.json({ limit: '256kb' }))
  app.get('/api/health', (_req, res) => {
    const ready = mongoose.connection.readyState === 1
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' })
  })
  app.use('/api/auth', authRouter(new URL(origin).protocol === 'https:'))
  app.use('/api/projects', requireUser, projects)
  app.use('/api', () => { throw notFound() })

  if (serveClient) {
    const client = fileURLToPath(new URL('../../client/dist/', import.meta.url))
    app.use(express.static(client))
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: client }))
  }
  app.use(sendError)
  return app
}
