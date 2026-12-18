import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { parseCookie } from 'cookie'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { HttpError } from './http.ts'
import { Session, User } from './models.ts'

declare module 'express-serve-static-core' {
  interface Locals {
    user: { id: string, email: string }
  }
}

const COOKIE = 'recheck.sid'
const LIFETIME = 7 * 24 * 60 * 60 * 1000
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
})

function deriveKey(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 2 ** 16, r: 8, p: 2, maxmem: 96 * 1024 * 1024 },
      (error, value) => error ? reject(error) : resolve(value))
  })
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function currentSession(req: Request) {
  const token = parseCookie(req.headers.cookie ?? '')[COOKIE]
  return token ? digest(token) : null
}

async function revoke(req: Request) {
  const id = currentSession(req)
  if (id) await Session.deleteOne({ _id: id })
}

export const requireUser: RequestHandler = async (req, res, next) => {
  const id = currentSession(req)
  const session = id && await Session.findOne({ _id: id, expiresAt: { $gt: new Date() } })
  const user = session && await User.findById(session.userId)
  if (!user) throw new HttpError(401, 'NO_SESSION', 'Please sign in again.')
  res.locals.user = { id: user.id, email: user.email }
  next()
}

export function authRouter(secure: boolean) {
  const router = Router()
  const cookie = { path: '/', httpOnly: true, secure, sameSite: 'lax' as const }
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMIT', message: 'Too many attempts. Try again in 15 minutes.' } },
  })

  async function signIn(req: Request, res: Response, user: { id: string, email: string }) {
    await revoke(req)
    const token = randomBytes(32).toString('hex')
    await Session.create({ _id: digest(token), userId: user.id, expiresAt: new Date(Date.now() + LIFETIME) })
    res.cookie(COOKIE, token, { ...cookie, maxAge: LIFETIME })
    res.json({ id: user.id, email: user.email })
  }

  router.post('/register', limit, async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const salt = randomBytes(16).toString('hex')
    const hash = await deriveKey(password, salt)
    try {
      const user = await User.create({ email, passwordHash: salt + ':' + hash.toString('hex') })
      await signIn(req, res.status(201), user)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new HttpError(409, 'DUPLICATE_EMAIL', 'An account already exists for this email.')
      }
      throw error
    }
  })

  router.post('/login', limit, async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const user = await User.findOne({ email }).select('+passwordHash')
    // Do the same expensive work for unknown addresses.
    const [salt, stored] = user?.passwordHash.split(':') ?? []
    const actual = await deriveKey(password, salt ?? 'missing-account')
    if (!user || !stored || !timingSafeEqual(actual, Buffer.from(stored, 'hex'))) {
      throw new HttpError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect.')
    }
    await signIn(req, res, user)
  })

  router.get('/me', requireUser, (_req, res) => res.json(res.locals.user))
  router.post('/logout', async (req, res) => {
    await revoke(req)
    res.clearCookie(COOKIE, cookie).sendStatus(204)
  })
  return router
}
