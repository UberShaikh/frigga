import { describe, expect, it } from 'vitest'
import { assignSteps, evaluateRun, nextStatus, statuses, submission } from './workflow.ts'

const steps = assignSteps([
  { action: 'Refresh', expected: 'Quantity stays at 3' },
  { action: 'Check out', expected: 'Total includes three items' },
])
const [first, second] = steps.map(step => step.id)
const pass = { stepId: first, outcome: 'Pass', note: '' }
const fail = { stepId: first, outcome: 'Fail', note: 'Reset to 1' }
const blocked = { stepId: second, outcome: 'Blocked' }

describe('Manual lifecycle', () => {
  const destinations: Record<string, string> = {
    'Open:start': 'In progress',
    'Reopened:start': 'In progress',
    'In progress:ready': 'Ready',
    'Ready:revise': 'In progress',
    'Verified:revise': 'In progress',
  }
  for (const state of statuses) {
    for (const action of ['start', 'ready', 'revise'] as const) {
      it(state + ' / ' + action, () => {
        const destination = destinations[state + ':' + action]
        if (destination) expect(nextStatus(state, action)).toBe(destination)
        else expect(() => nextStatus(state, action)).toThrow()
      })
    }
  }
})

describe('Run evaluation', () => {
  function evaluate(answers: unknown[]) {
    const parsed = submission.parse({ expectedRevision: 2, build: '1.8.2', answers })
    return evaluateRun(steps, parsed.answers)
  }

  it.each([
    { name: 'incomplete', input: [pass] },
    { name: 'duplicate', input: [pass, pass] },
    { name: 'extra', input: [fail, blocked, blocked] },
    { name: 'foreign', input: [pass, { ...pass, stepId: crypto.randomUUID() }] },
    { name: 'unknown outcome', input: [{ ...pass, outcome: 'Skipped' }, blocked] },
    { name: 'failure without observation', input: [{ ...fail, note: ' ' }, blocked] },
    { name: 'blocked after a pass', input: [pass, blocked] },
    { name: 'failure only later in procedure', input: [{ ...fail, stepId: second }, { ...blocked, stepId: first }] },
  ])('rejects $name', ({ input }) => {
    expect(() => evaluate(input)).toThrow()
  })

  it('restores the stored order and keeps independent steps testable after a failure', () => {
    const result = evaluate([{ ...pass, stepId: second }, fail])
    expect(result.status).toBe('Reopened')
    expect(result.steps.map(step => step.outcome)).toEqual(['Fail', 'Pass'])
  })
})
