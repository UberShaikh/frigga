import { Schema, model } from 'mongoose'

const userSchema = new Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
})

const sessionSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})

const projectSchema = new Schema({
  ownerId: { type: Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  name: { type: String, required: true },
  counter: { type: Number, default: 0 },
})
projectSchema.index({ ownerId: 1, key: 1 }, { unique: true })

const step = {
  id: { type: String, required: true },
  action: { type: String, required: true },
  expected: { type: String, required: true },
}

const bugSchema = new Schema({
  projectId: { type: Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  title: { type: String, required: true },
  severity: { type: String, required: true },
  environment: { type: String, required: true },
  observation: { type: String, default: '' },
  status: { type: String, default: 'Open' },
  revision: { type: Number, default: 0 },
  steps: [new Schema(step, { _id: false })],
}, { timestamps: true })
bugSchema.index({ projectId: 1, key: 1 }, { unique: true })
bugSchema.index({ projectId: 1, updatedAt: -1, _id: -1 })
bugSchema.index({ projectId: 1, status: 1, updatedAt: -1, _id: -1 })

const runSchema = new Schema({
  bugId: { type: Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  title: { type: String, required: true },
  environment: { type: String, required: true },
  tester: { type: String, required: true },
  build: { type: String, required: true },
  verdict: { type: String, required: true },
  steps: [new Schema({
    ...step,
    outcome: { type: String, required: true },
    note: { type: String, default: '' },
  }, { _id: false })],
}, { timestamps: { createdAt: true, updatedAt: false } })
runSchema.index({ bugId: 1, createdAt: -1, _id: -1 })

export const User = model('User', userSchema)
export const Session = model('Session', sessionSchema)
export const Project = model('Project', projectSchema)
export const Bug = model('Bug', bugSchema)
export const Run = model('Run', runSchema)

export function publicProject(project: InstanceType<typeof Project>) {
  return { id: project.id, name: project.name, key: project.key }
}

export function publicRecord(doc: InstanceType<typeof Bug> | InstanceType<typeof Run>) {
  const { _id, ...record } = doc.toObject({ versionKey: false })
  return { ...record, id: _id.toString() }
}
