import { Router } from 'express'
import { Types, type PipelineStage } from 'mongoose'
import { z } from 'zod'
import { Bug, Project, Run, publicProject, publicRecord } from './models.ts'
import { HttpError, conflict, notFound, objectId, pageSize, pagination } from './http.ts'
import { assignSteps, edit, nextStatus, report, statuses, transition } from './workflow.ts'
import { submitRun } from './submitRun.ts'

const newProject = z.strictObject({
  name: z.string().trim().min(1).max(60),
  key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,7}$/, 'Use 2–8 letters or digits, starting with a letter.'),
})

const filters = pagination.extend({
  status: z.enum(statuses).optional(),
  q: z.string().trim().max(160).optional(),
}).strict()

export const projects = Router()

projects.get('/', async (_req, res) => {
  const items = await Project.find({ ownerId: res.locals.user.id }).sort({ name: 1, _id: 1 })
  res.json(items.map(publicProject))
})

projects.post('/', async (req, res) => {
  const fields = newProject.parse(req.body)
  try {
    const project = await Project.create({ ...fields, ownerId: res.locals.user.id })
    res.status(201).json(publicProject(project))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      throw new HttpError(409, 'DUPLICATE_KEY', 'You already have a project with this key.')
    }
    throw error
  }
})

projects.param('projectId', async (_req, res, next, value) => {
  const owned = await Project.exists({ _id: objectId(value), ownerId: res.locals.user.id })
  if (!owned) throw notFound()
  next()
})

const collection = '/:projectId/bugs'
const detail = '/:projectId/bugs/:bugId'

// Count and page the same input so a concurrent write cannot split the two results.
function pageStages(page: number): PipelineStage[] {
  return [
    { $facet: {
      items: [
        { $skip: (page - 1) * pageSize },
        { $limit: pageSize },
        { $set: { id: { $toString: '$_id' } } },
        { $unset: ['_id', '__v'] },
      ],
      counts: [{ $count: 'total' }],
    } },
    { $project: { items: 1, total: { $ifNull: [{ $first: '$counts.total' }, 0] } } },
  ]
}

projects.get(collection, async (req, res) => {
  const { q, status, page } = filters.parse(req.query)
  const filter = {
    projectId: new Types.ObjectId(req.params.projectId),
    ...(status && { status }),
    ...(q && { $or: [
      { key: q.toUpperCase() },
      { title: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ] }),
  }
  const [result] = await Bug.aggregate([
    { $match: filter },
    { $sort: { updatedAt: -1, _id: -1 } },
    { $project: { key: 1, title: 1, severity: 1, status: 1, updatedAt: 1 } },
    ...pageStages(page),
  ])
  res.json({ ...result, page, pageSize })
})

projects.post(collection, async (req, res) => {
  const input = report.parse(req.body)
  const project = await Project.findOneAndUpdate(
    { _id: req.params.projectId, ownerId: res.locals.user.id },
    { $inc: { counter: 1 } },
    { returnDocument: 'after' },
  )
  if (!project) throw notFound()
  const bug = await Bug.create({
    ...input, projectId: project._id, key: project.key + '-' + project.counter,
    steps: assignSteps(input.steps),
  })
  res.status(201).json(publicRecord(bug))
})

async function findBug(projectId: string, bugId: string, expectedRevision?: number) {
  const bug = await Bug.findOne({ _id: objectId(bugId), projectId })
  if (!bug) throw notFound()
  if (expectedRevision !== undefined && expectedRevision !== bug.revision) throw conflict()
  return bug
}

async function updateBug(bug: InstanceType<typeof Bug>, change: object) {
  const updated = await Bug.findOneAndUpdate(
    { _id: bug._id, projectId: bug.projectId, revision: bug.revision, status: bug.status },
    { $set: change, $inc: { revision: 1 } },
    { returnDocument: 'after', runValidators: true },
  )
  if (!updated) throw conflict()
  return publicRecord(updated)
}

projects.get(detail, async (req, res) => {
  res.json(publicRecord(await findBug(req.params.projectId, req.params.bugId)))
})

projects.patch(detail, async (req, res) => {
  const { expectedRevision, steps, ...fields } = edit.parse(req.body)
  const bug = await findBug(req.params.projectId, req.params.bugId, expectedRevision)
  if (!['Open', 'Reopened', 'In progress'].includes(bug.status)) {
    throw new HttpError(409, 'LOCKED', 'Move the report back to In progress before editing.')
  }
  res.json(await updateBug(bug, { ...fields, steps: assignSteps(steps, bug.steps) }))
})

projects.post(`${detail}/transitions`, async (req, res) => {
  const { expectedRevision, action } = transition.parse(req.body)
  const bug = await findBug(req.params.projectId, req.params.bugId, expectedRevision)
  res.json(await updateBug(bug, { status: nextStatus(bug.status, action) }))
})

projects.get(`${detail}/runs`, async (req, res) => {
  const { page } = pagination.strict().parse(req.query)
  const bug = await findBug(req.params.projectId, req.params.bugId)
  const [result] = await Run.aggregate([
    { $match: { bugId: bug._id } },
    { $sort: { createdAt: -1, _id: -1 } },
    ...pageStages(page),
  ])
  res.json({ ...result, page, pageSize })
})

projects.post(`${detail}/runs`, async (req, res) => {
  const { projectId, bugId } = req.params
  const result = await submitRun(projectId, objectId(bugId), res.locals.user.email, req.body)
  res.status(201).json(result)
})
