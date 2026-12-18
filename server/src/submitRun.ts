import mongoose from 'mongoose'
import { conflict, HttpError, notFound } from './http.ts'
import { Bug, Run, publicRecord } from './models.ts'
import { evaluateRun, submission } from './workflow.ts'

export async function submitRun(projectId: string, bugId: string, tester: string, body: unknown) {
  const { expectedRevision, build, answers } = submission.parse(body)
  return mongoose.connection.transaction(async session => {
    const bug = await Bug.findOne({ _id: bugId, projectId }).session(session)
    if (!bug) throw notFound()
    if (bug.revision !== expectedRevision) throw conflict()
    if (bug.status !== 'Ready' && bug.status !== 'Verified') {
      throw new HttpError(409, 'NOT_READY', 'This report is not ready for verification.')
    }

    const { steps, verdict, status } = evaluateRun(bug.steps, answers)
    const updated = await Bug.findOneAndUpdate(
      { _id: bugId, projectId, status: bug.status, revision: expectedRevision },
      { $set: { status }, $inc: { revision: 1 } },
      { session, returnDocument: 'after' },
    )
    if (!updated) throw conflict()

    const run = new Run({
      bugId, key: bug.key, title: bug.title, environment: bug.environment,
      tester, build, steps, verdict,
    })
    await run.save({ session })
    return { bug: publicRecord(updated), run: publicRecord(run) }
  })
}
