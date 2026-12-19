import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from './app.ts'
import { publicOrigin, startupHint } from './server.ts'
import { Bug, Project, Run, Session, User } from './models.ts'

const origin = 'http://localhost:5173'
const app = createApp(origin)
const account = { email: 'tester@example.test', password: 'local-tests-only' }
const report = {
  title: 'Cart [3] resets', severity: 'High', environment: 'Chrome',
  observation: 'Quantity returns to one',
  steps: [
    { action: 'Refresh', expected: 'Quantity remains 3' },
    { action: 'Check out', expected: 'Total for three units' },
  ],
}
let replica: MongoMemoryReplSet
const owner = request.agent(app).set('Origin', origin)
let collection: string
let projectNumber = 0

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await mongoose.connect(replica.getUri('recheck_test'))
  await Promise.all([User.init(), Session.init(), Project.init(), Bug.init(), Run.init()])
  await owner.post('/api/auth/register').send(account).expect(201)
}, 900_000)

beforeEach(async () => {
  const key = 'TEST' + ++projectNumber
  const response = await owner.post('/api/projects').send({ name: 'Storefront', key }).expect(201)
  collection = '/api/projects/' + response.body.id + '/bugs'
})

afterAll(async () => {
  await mongoose.disconnect()
  await replica?.stop()
}, 30_000)

it('uses the Render URL, allows a custom domain and rejects insecure hosted origins', () => {
  const env = { RENDER: 'true', RENDER_EXTERNAL_URL: 'https://example.onrender.com/' }
  expect(publicOrigin(env, 10000)).toBe('https://example.onrender.com')
  expect(publicOrigin({ ...env, APP_ORIGIN: 'https://bugs.example.test' }, 10000)).toBe('https://bugs.example.test')
  expect(() => publicOrigin({ ...env, APP_ORIGIN: 'http://localhost:4000' }, 10000)).toThrow()
  expect(publicOrigin({}, 4000)).toBe('http://localhost:4000')
})

it('distinguishes connection failures without logging driver messages or secrets', () => {
  const error = new Error('mongodb+srv://user:private@example.test/recheck')
  error.name = 'MongooseServerSelectionError'
  expect(startupHint(error)).toContain('Atlas IP access')
  expect(startupHint(error)).not.toContain('private')
  expect(startupHint({ code: 18 })).toContain('database user')
  expect(startupHint({ code: 13 })).toContain('permissions')
  expect(startupHint({ code: 'ENOTFOUND' })).toContain('DNS')
  expect(startupHint(new Error('private'))).not.toContain('private')
})

it('serves health checks without authentication and issues secure cookies for HTTPS', async () => {
  const hosted = 'https://example.onrender.com'
  const client = request(createApp(hosted, true))
  await client.get('/api/health').expect(200, { status: 'ok' })
  await client.post('/api/auth/login').set('Origin', origin).send(account).expect(403)
  const response = await client.post('/api/auth/login').set('Origin', hosted).send(account).expect(200)
  expect(response.get('Set-Cookie')?.[0]).toContain('Secure')
})

it('normalizes email, hashes passwords and invalidates rotated, expired and logged-out sessions', async () => {
  const agent = request.agent(app).set('Origin', origin)
  await agent.post('/api/auth/register').send({ ...account, email: ' Tester@Example.test ' }).expect(409)
  expect(await User.countDocuments({ email: account.email })).toBe(1)
  const user = await User.findOne({ email: account.email }).select('+passwordHash')
  expect(user?.passwordHash).not.toContain(account.password)
  await agent.post('/api/auth/login').send({ ...account, password: 'wrong-password' }).expect(401)
  const login = await agent.post('/api/auth/login').send(account).expect(200)
  const cookie = login.get('Set-Cookie')?.[0]
  expect(cookie).toMatch(/HttpOnly; SameSite=Lax/)
  expect(Object.keys(login.body).sort()).toEqual(['email', 'id'])
  await agent.get('/api/auth/me').expect(200, login.body)
  await agent.post('/api/auth/login').send(account).expect(200)
  await request(app).get('/api/auth/me').set('Cookie', cookie ?? '').expect(401)
  await agent.post('/api/auth/logout').send({}).expect(204)
  await agent.get('/api/projects').expect(401)
  const temporary = await agent.post('/api/auth/register').send({ ...account, email: 'expire@example.test' }).expect(201)
  await Session.updateOne({ userId: temporary.body.id }, { expiresAt: new Date(0) })
  await agent.get('/api/auth/me').expect(401)
})

it('keeps the previous login and rolls back registration if the session insert fails', async () => {
  const database = mongoose.connection.db
  if (!database || database.databaseName !== 'recheck_test') throw new Error('Expected isolated test database')
  const email = 'rollback@example.test'
  await database.command({ collMod: 'sessions', validator: { userId: { $exists: false } } })
  try {
    await owner.post('/api/auth/register').send({ ...account, email }).expect(500)
    expect(await User.exists({ email })).toBeNull()
    const me = await owner.get('/api/auth/me').expect(200)
    expect(me.body.email).toBe(account.email)
  } finally {
    await database.command({ collMod: 'sessions', validator: {} })
  }
})

it.each([
  { proxies: ['127.0.0.1', '::1'], trusted: true },
  { proxies: ['192.0.2.10'], trusted: false },
])('uses forwarded addresses for login limits only from trusted peers (trusted=$trusted)', async ({ proxies, trusted }) => {
  const client = request(createApp(origin, false, proxies))
  const attempt = (ip: string) => client.post('/api/auth/login')
    .set('Origin', origin).set('X-Forwarded-For', ip).send({})
  for (let i = 0; i < 15; i++) await attempt('192.0.2.1').expect(400)
  await attempt('192.0.2.1').expect(429)
  await attempt('192.0.2.2').expect(trusted ? 400 : 429)
})

it('rejects cross-origin writes, malformed JSON, invalid reports and forged properties', async () => {
  const before = await Bug.countDocuments()
  await owner.post(collection).set('Origin', 'http://other.test').send(report).expect(403)
  await owner.post(collection).type('json').send('{').expect(400)
  await owner.post(collection).send({ ...report, steps: [] }).expect(400)
  await owner.post(collection).send({ ...report, status: 'Verified' }).expect(400)
  await owner.get(collection + '?page=-1').expect(400)
  expect(await Bug.countDocuments()).toBe(before)
})

it('allocates distinct keys and searches literal text with stable paging and status filters', async () => {
  const created = await Promise.all(Array.from({ length: 13 }, () => owner.post(collection).send(report).expect(201)))
  expect(new Set(created.map(item => item.body.key)).size).toBe(13)
  const page = await owner.get(collection).query({ page: 2, q: '[3]', status: 'Open' }).expect(200)
  expect(page.body.total).toBe(13)
  expect(page.body.items).toHaveLength(1)
  expect(Object.keys(page.body.items[0]).sort()).toEqual(['id', 'key', 'severity', 'status', 'title', 'updatedAt'])
  const key = created[0]?.body.key
  const exact = await owner.get(collection).query({ q: key.toLowerCase() }).expect(200)
  expect(exact.body.items[0].key).toBe(key)
  const filtered = await owner.get(collection).query({ status: 'Ready' }).expect(200)
  expect(filtered.body.total).toBe(0)
})

it('scopes reads, transitions, edits and run history to the project and owner', async () => {
  const other = request.agent(app).set('Origin', origin)
  await other.post('/api/auth/register').send({ ...account, email: 'other@example.test' }).expect(201)
  const { body: bug } = await owner.post(collection).send(report).expect(201)
  const path = collection + '/' + bug.id
  await other.get(collection).expect(404)
  await other.get(path).expect(404)
  await other.get(path + '/runs').expect(404)
  await other.patch(path).send({ ...report, expectedRevision: 0 }).expect(404)
  await other.post(path + '/transitions').send({ action: 'start', expectedRevision: 0 }).expect(404)
  await other.post(path + '/runs').send({}).expect(404)
  const second = await owner.post('/api/projects').send({ name: 'Mobile', key: 'APP' }).expect(201)
  const base = '/api/projects/' + second.body.id + '/bugs'
  await owner.get(base + '/' + bug.id + '/runs').expect(404)
  const created = await owner.post(base).send(report).expect(201)
  expect(created.body.key).toBe('APP-1')
  expect((await Bug.findById(bug.id))?.revision).toBe(0)
})

it('retains step IDs on reorder, preserves omitted observations and prevents stale edits', async () => {
  const { body: bug } = await owner.post(collection).send(report).expect(201)
  const path = collection + '/' + bug.id
  const input = { ...report, observation: undefined, steps: [...bug.steps].reverse(), expectedRevision: 0 }
  await owner.patch(path).send({ ...input, steps: [bug.steps[0], bug.steps[0]] }).expect(400)
  await owner.patch(path).send({ ...input, steps: [{ ...bug.steps[0], id: crypto.randomUUID() }] }).expect(400)
  const edits = await Promise.all([owner.patch(path).send(input), owner.patch(path).send(input)])
  expect(edits.map(response => response.status).sort()).toEqual([200, 409])
  const saved = await owner.get(path).expect(200)
  expect(saved.body).toMatchObject({ steps: input.steps, revision: 1, observation: report.observation })
})

it('preserves evidence across fail, revise, pass and conflicting regressions', async () => {
  const { body: bug } = await owner.post(collection).send(report).expect(201)
  const path = collection + '/' + bug.id
  const runs = path + '/runs'
  const move = (action: string, expectedRevision: number) =>
    owner.post(path + '/transitions').send({ action, expectedRevision })
  const pass = bug.steps.map(({ id }: { id: string }) => ({ stepId: id, outcome: 'Pass' }))
  const failed = [
    { ...pass[1], outcome: 'Blocked' },
    { ...pass[0], outcome: 'Fail', note: 'Reset to one' },
  ]
  const run = (expectedRevision: number, build: string, answers: unknown[]) =>
    owner.post(runs).send({ expectedRevision, build, answers })
  await move('ready', 0).expect(409)
  await move('start', 0).expect(200)
  await move('ready', 1).expect(200)
  await owner.patch(path).send({ ...report, expectedRevision: 2 }).expect(409)
  await run(2, 'bad', [pass[0]]).expect(400)
  await run(2, 'bad', [{ ...pass[0], note: 'orphan' }, pass[1]]).expect(400)
  await run(2, '1.8.2', failed).expect(201)
  expect((await Bug.findById(bug.id))?.status).toBe('Reopened')
  await move('start', 3).expect(200)
  const steps = [{ ...bug.steps[0], action: 'Hard refresh' }, bug.steps[1]]
  await owner.patch(path).send({ ...report, steps, expectedRevision: 4 }).expect(200)
  await move('ready', 5).expect(200)
  await run(2, 'stale', pass).expect(409)
  const fixed = await run(6, '1.8.3', pass).expect(201)
  expect(fixed.body.bug.status).toBe('Verified')
  const race = await Promise.all([run(7, '1.9.0', failed), run(7, '1.9.0', failed)])
  expect(race.map(response => response.status).sort()).toEqual([201, 409])
  expect(await Bug.findById(bug.id)).toMatchObject({ status: 'Reopened', revision: 8 })
  const history = await owner.get(runs).expect(200)
  expect(history.body.total).toBe(3)
  expect(history.body.items[2].steps[0]).toMatchObject({ action: 'Refresh', note: 'Reset to one' })
  expect(history.body.items[1].steps[0].action).toBe('Hard refresh')
})

it('rolls the bug update back when MongoDB refuses the history insert', async () => {
  const { body: bug } = await owner.post(collection).send(report).expect(201)
  await Bug.updateOne({ _id: bug.id }, { status: 'Ready' })
  const database = mongoose.connection.db
  if (!database || database.databaseName !== 'recheck_test') throw new Error('Expected isolated test database')
  await database.command({ collMod: 'runs', validator: { build: { $ne: 'reject-this-test' } } })
  try {
    const answers = bug.steps.map(({ id }: { id: string }) => ({ stepId: id, outcome: 'Pass' }))
    const result = await owner.post(collection + '/' + bug.id + '/runs')
      .send({ expectedRevision: 0, build: 'reject-this-test', answers }).expect(500)
    expect(result.body.error.code).toBe('INTERNAL')
    expect(await Bug.findById(bug.id)).toMatchObject({ revision: 0, status: 'Ready' })
    expect(await Run.countDocuments({ bugId: bug.id })).toBe(0)
  } finally {
    await database.command({ collMod: 'runs', validator: {} })
  }
})
