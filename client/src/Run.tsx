import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, CircleMinus, Tag, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, ApiError, messageFor } from './api'
import { BugHeading, BugPage, StepText } from './Bug'
import { LIMITS, type Bug, type Outcome, type Project, type Step } from './types'
import { useDraftGuard } from './useDraftGuard'
import styles from './Run.module.css'

const OUTCOMES = [
  { value: 'Pass', label: 'Passed', icon: Check },
  { value: 'Fail', label: 'Failed', icon: X },
  { value: 'Blocked', label: 'Blocked', icon: CircleMinus },
] as const

type Draft = { outcome?: Outcome, note?: string }
type Problem = { input: string, text: string }
type SubmissionError = { message: string, recovery?: 'history' | 'review' }

function OutcomeField({ step, number, answer, canBlock, update, disabled }: {
  step: Step
  number: number
  answer: Draft
  canBlock: boolean
  update: (change: Draft) => void
  disabled: boolean
}) {
  const invalid = !canBlock && answer.outcome === 'Blocked'
  const errorId = `error-${step.id}`
  return (
    <li className={styles.row}>
      <StepText step={step} number={number} />
      <fieldset disabled={disabled} className={styles.options}
        aria-describedby={`instruction-${step.id}${invalid ? ' ' + errorId : ''}`}>
        <legend className="srOnly">Step {number} outcome</legend>
        {OUTCOMES.map(({ value, icon: Icon }) => (
          <label key={value} data-outcome={value}>
            <input
              type="radio"
              name={step.id}
              id={`${value}-${step.id}`}
              value={value}
              checked={answer.outcome === value}
              disabled={value === 'Blocked' && !canBlock && !invalid}
              onChange={() => update({ outcome: value })}
            />
            <span><Icon size={16} aria-hidden />{value}</span>
          </label>
        ))}
      </fieldset>
      {invalid && (
        <p className="error" id={errorId} role="alert">
          No earlier step failed. Choose Pass or Fail for this step.
        </p>
      )}
      {answer.outcome === 'Fail' && (
        <label className={styles.note}>
          Failure note<span className="srOnly"> for step {number}</span>
          <textarea
            className="field"
            id={`note-${step.id}`}
            rows={2}
            required
            disabled={disabled}
            maxLength={LIMITS.note}
            placeholder="Describe what happened instead."
            value={answer.note ?? ''}
            onChange={event => update({ note: event.target.value })}
          />
        </label>
      )}
    </li>
  )
}

function Runner({ bug, path }: { bug: Bug, path: string }) {
  const { search } = useLocation()
  const navigate = useNavigate()
  const [build, setBuild] = useState('')
  const [draft, setDraft] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<SubmissionError>()
  const saved = useDraftGuard(
    Boolean(build) || Object.keys(draft).length > 0,
    'Leave this run and discard your unsaved answers?',
    busy,
  )
  const issue = path + search
  const firstFailure = bug.steps.findIndex(step => draft[step.id]?.outcome === 'Fail')
  const canBlock = (index: number) => firstFailure >= 0 && index > firstFailure
  const answered = bug.steps.filter(step => draft[step.id]?.outcome).length
  const progress = `${answered} of ${bug.steps.length} answered`
  const failed = firstFailure >= 0

  function firstProblem(): Problem | undefined {
    if (!build.trim()) return { input: 'build', text: 'Enter the tested build' }
    for (const [index, step] of bug.steps.entries()) {
      const answer = draft[step.id]
      if (!answer?.outcome) return { input: `Pass-${step.id}`, text: `Choose an outcome for step ${index + 1}` }
      if (answer.outcome === 'Fail' && !answer.note?.trim()) {
        return { input: `note-${step.id}`, text: `Add a failure note for step ${index + 1}` }
      }
      if (answer.outcome === 'Blocked' && !canBlock(index)) {
        return { input: `Blocked-${step.id}`, text: `Correct the blocked answer on step ${index + 1}` }
      }
    }
  }
  const problem = firstProblem()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (problem || busy || error?.recovery === 'review') return
    const form = event.currentTarget
    setBusy(true)
    setError(undefined)
    const answers = bug.steps.map(({ id }) => {
      const { outcome, note } = draft[id] ?? {}
      return { stepId: id, outcome, note: outcome === 'Fail' ? note?.trim() : undefined }
    })
    try {
      const { bug: updated } = await api<{ bug: Bug }>(`${path}/runs`, {
        method: 'POST',
        body: { build: build.trim(), expectedRevision: bug.revision, answers },
      })
      if (!form.isConnected) return
      if (form.closest('[hidden]')) {
        setBusy(false)
        setError({ message: 'Run saved. Open the report to see the latest result.', recovery: 'review' })
        return
      }
      saved.current = true
      void navigate(issue, { replace: true, state: `run-saved-${updated.revision}` })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError({ message: 'Draft preserved. Review and submit again.' })
      } else if (err instanceof ApiError && err.status === 409) {
        setError({ message: 'This issue changed. Your answers are still here for comparison.', recovery: 'review' })
      } else if (!(err instanceof ApiError) || err.status >= 500) {
        setError({ message: 'Couldn’t confirm the result. Check history before submitting again.', recovery: 'history' })
      } else {
        setError({ message: messageFor(err) })
      }
      setBusy(false)
    }
  }

  return (
    <>
      <BugHeading bug={bug} verifying>
        {busy ? <span role="status">Submitting…</span> : <Link className="button" to={issue}>Cancel run</Link>}
      </BugHeading>
      <form className={styles.layout} onSubmit={submit} noValidate>
        <section className={`panel ${styles.build}`}>
          <h2>Run summary</h2>
          <label htmlFor="build">Tested build</label>
          <div>
            <Tag size={16} aria-hidden />
            <input
              className="field mono"
              id="build"
              placeholder="e.g. 1.8.2"
              autoComplete="off"
              required
              maxLength={LIMITS.build}
              value={build}
              disabled={busy}
              onChange={event => setBuild(event.target.value)}
            />
          </div>
        </section>
        <section className={`panel ${styles.steps}`}>
          <header>
            <h2>Verification steps</h2>
            <span>{progress}</span>
            <p>Use Blocked when an earlier failure prevents a step.</p>
          </header>
          <ol>
            {bug.steps.map((step, index) => (
              <OutcomeField
                key={step.id}
                step={step}
                number={index + 1}
                answer={draft[step.id] ?? {}}
                canBlock={canBlock(index)}
                disabled={busy}
                update={change => setDraft(previous => ({
                  ...previous, [step.id]: { ...previous[step.id], ...change },
                }))}
              />
            ))}
          </ol>
        </section>
        <section className={`panel ${styles.summary}`} aria-label="Results">
          <div className={styles.progress}><strong>Progress</strong><span>{progress}</span></div>
          <div className={styles.bar} aria-hidden>
            {bug.steps.map(step => <span key={step.id} data-outcome={draft[step.id]?.outcome} />)}
          </div>
          <div className={styles.counts}>
            {OUTCOMES.map(({ value, label, icon: Icon }) => (
              <div key={value} data-outcome={value}>
                <Icon size={20} aria-hidden />
                {label}
                <strong>{bug.steps.filter(step => draft[step.id]?.outcome === value).length}</strong>
              </div>
            ))}
          </div>
          <div className={styles.result} aria-live="polite">
            {problem ? (
              <button type="button" className="link" onClick={() => document.getElementById(problem.input)?.focus()}>
                {problem.text}
              </button>
            ) : (
              <>Status after submission <strong data-outcome={failed ? 'Fail' : 'Pass'}>{failed ? 'Reopened' : 'Verified'}</strong></>
            )}
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {error.message}{' '}
              {error.recovery && (
                <a href={issue} target="_blank" rel="noopener noreferrer">
                  {error.recovery === 'review' ? 'View latest report' : 'Check history'} in a new tab
                </a>
              )}
            </p>
          )}
          <button className="button primary" type="submit" disabled={!!problem || busy || error?.recovery === 'review'}>
            {busy ? 'Submitting…' : problem ? 'Submit run' : failed ? 'Submit and reopen' : 'Submit and verify'}
            <ArrowRight aria-hidden size={16} />
          </button>
        </section>
      </form>
    </>
  )
}

export function Run({ project }: { project: Project }) {
  const { search } = useLocation()
  return (
    <BugPage project={project}>
      {(bug, path) => bug.status === 'Ready' || bug.status === 'Verified' ? (
        <Runner bug={bug} path={path} />
      ) : (
        <>
          <BugHeading bug={bug} verifying><Link className="button" to={path + search}>View issue</Link></BugHeading>
          <p role="alert">This issue must be Ready or Verified to start a run.</p>
        </>
      )}
    </BugPage>
  )
}
