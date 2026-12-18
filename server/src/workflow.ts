import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { HttpError } from './http.ts'

const required = (max: number) => z.string().trim().min(1, 'This field is required.').max(max)
const step = z.strictObject({ action: required(500), expected: required(500) })
const revision = z.number().int().nonnegative()

export const statuses = ['Open', 'In progress', 'Ready', 'Verified', 'Reopened'] as const
export const report = z.strictObject({
  title: required(160),
  environment: required(160),
  observation: z.string().trim().max(2000).optional(),
  severity: z.enum(['Low', 'Medium', 'High', 'Critical']),
  steps: z.array(step).min(1).max(30),
})
export const edit = report.extend({
  expectedRevision: revision,
  steps: z.array(step.extend({ id: z.uuid().optional() })).min(1).max(30),
})
export const transition = z.strictObject({
  expectedRevision: revision,
  action: z.enum(['start', 'ready', 'revise']),
})
export const submission = z.strictObject({
  expectedRevision: revision,
  build: required(80),
  answers: z.array(z.strictObject({
    stepId: z.uuid(),
    outcome: z.enum(['Pass', 'Fail', 'Blocked']),
    note: z.string().trim().max(1000).default(''),
  })).min(1).max(30),
})

export function assignSteps(steps: z.infer<typeof edit>['steps'], previous: { id: string }[] = []) {
  const available = new Set(previous.map(item => item.id))
  return steps.map(item => {
    if (item.id && !available.delete(item.id)) {
      throw new HttpError(400, 'INVALID_STEP', 'Each existing step must belong to this report and appear once.')
    }
    return { ...item, id: item.id ?? randomUUID() }
  })
}

export function nextStatus(status: string, action: z.infer<typeof transition>['action']) {
  if (action === 'start' && (status === 'Open' || status === 'Reopened')) return 'In progress'
  if (action === 'ready' && status === 'In progress') return 'Ready'
  if (action === 'revise' && (status === 'Ready' || status === 'Verified')) return 'In progress'
  throw new HttpError(409, 'INVALID_TRANSITION', 'That action is unavailable in the current state.')
}

export function evaluateRun(
  steps: { id: string, action: string, expected: string }[],
  answers: z.infer<typeof submission>['answers'],
) {
  const byId = new Map(answers.map(answer => [answer.stepId, answer]))
  const invalid = new HttpError(400, 'INVALID_ANSWERS', 'Provide exactly one answer for each step.')
  if (byId.size !== steps.length || answers.length !== steps.length) throw invalid

  let failed = false
  const snapshot = steps.map(({ id, action, expected }) => {
    const answer = byId.get(id)
    if (!answer) throw invalid
    const { outcome, note } = answer
    if (outcome !== 'Fail' && note) {
      throw new HttpError(400, 'UNEXPECTED_NOTE', 'Only failed steps can have a failure note.')
    }
    if (outcome === 'Blocked' && !failed) {
      throw new HttpError(400, 'NOT_BLOCKED', 'A blocked step requires an earlier failure.')
    }
    if (outcome === 'Fail') {
      if (!note) throw new HttpError(400, 'MISSING_NOTE', 'Describe each failure before submitting.')
      failed = true
    }
    return { id, action, expected, outcome, note: outcome === 'Fail' ? note : '' }
  })
  return { steps: snapshot, verdict: failed ? 'Failed' : 'Passed', status: failed ? 'Reopened' : 'Verified' }
}
