import { useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronDown, CircleX, Play } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, ApiError, messageFor, useQuery } from './api'
import { BugHeading, BugPage, StepText } from './Bug'
import type { Bug, Project, VerificationRun } from './types'
import styles from './Bug.module.css'

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function HistoryEntry({ run }: { run: VerificationRun }) {
  const passed = run.verdict === 'Passed'
  const VerdictIcon = passed ? CheckCircle2 : CircleX
  const counts = ['Pass', 'Fail', 'Blocked'].map((value) =>
    run.steps.filter(step => step.outcome === value).length
  )
  return (
    <details className={styles.entry}>
      <summary>
        <strong className="mono">{run.build}</strong>
        <span className={passed ? styles.passed : styles.failed}>
          <VerdictIcon size={15} aria-hidden />{run.verdict}
        </span>
        <ChevronDown aria-hidden size={16} className={styles.chevron} />
        <time dateTime={run.createdAt}>{DATE.format(new Date(run.createdAt))}</time>
        <span>{counts[0]} passed · {counts[1]} failed · {counts[2]} blocked</span>
      </summary>
      <div className={styles.snapshot}>
        <strong>Run snapshot</strong>
        <p>{run.key} · {run.title}</p>
        <p>Environment · {run.environment}</p>
        <p>Tested by {run.tester}</p>
        <ol>
          {run.steps.map(step => (
            <li key={step.id}>
              <strong>{step.outcome}</strong> · {step.action}
              <p>Expected · {step.expected}</p>
              {step.note && <p className={styles.note}>Failure note · {step.note}</p>}
            </li>
          ))}
        </ol>
      </div>
    </details>
  )
}

type HistoryPage = { items: VerificationRun[], total: number, pageSize: number }

function History({ path }: { path: string }) {
  const [page, setPage] = useState(1)
  const { data, error, retry } = useQuery<HistoryPage>(`${path}/runs?page=${page}`)
  return (
    <section className={`panel ${styles.history}`} id="history">
      <h2>Run history</h2>
      {error && (
        <div className={styles.feedback}>
          <p role="alert">{messageFor(error)}</p>
          <button className="button" onClick={retry}>Retry</button>
        </div>
      )}
      {!error && !data && <p role="status">Loading runs…</p>}
      {data && (
        <>
          {!data.total && <p className="muted">No runs yet</p>}
          {data.items.map(run => <HistoryEntry key={run.id} run={run} />)}
          {data.total > data.pageSize && (
            <nav aria-label="Run history pages" className={styles.pages}>
              <button className="link" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button>
              <span>Page {page} of {Math.ceil(data.total / data.pageSize)}</span>
              <button className="link" disabled={page * data.pageSize >= data.total}
                onClick={() => setPage(page + 1)}>Older</button>
            </nav>
          )}
        </>
      )}
    </section>
  )
}

function Detail({ initial, path }: { initial: Bug, path: string }) {
  const { search, state } = useLocation()
  const navigate = useNavigate()
  const [bug, setBug] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const canRun = bug.status === 'Ready' || bug.status === 'Verified'
  const editPath = `${path}/edit${search}`

  async function changeStatus(action: 'start' | 'ready' | 'revise') {
    if (action === 'revise' && !window.confirm(
      'Move this issue back to In progress to edit the procedure? Previous runs will stay in history.'
    )) return
    setBusy(true)
    setError('')
    try {
      const updated = await api<Bug>(`${path}/transitions`, {
        method: 'POST',
        body: { action, expectedRevision: bug.revision },
      })
      setBug(updated)
      if (action === 'revise') void navigate(editPath)
    } catch (err) {
      setConflict(err instanceof ApiError && err.status === 409)
      setError(messageFor(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <BugHeading bug={bug}>
        {conflict ? (
          <button className="button" onClick={() => window.location.reload()}>Reload issue</button>
        ) : busy ? <span role="status">Updating issue…</span> : canRun ? (
          <>
            <button className="button" onClick={() => changeStatus('revise')}>Revise procedure</button>
            <Link className="button primary" to={`${path}/verify${search}`}>
              <Play size={16} aria-hidden />{bug.status === 'Verified' ? 'Run regression' : 'Start verification'}
            </Link>
          </>
        ) : (
          <>
            <Link className="button" to={editPath}>Edit report</Link>
            {bug.status === 'In progress' ? (
              <button className="button primary" onClick={() => changeStatus('ready')}>
                Request verification <ArrowRight size={16} aria-hidden />
              </button>
            ) : (
              <button className="button primary" onClick={() => changeStatus('start')}>Start work</button>
            )}
          </>
        )}
      </BugHeading>
      {error && <p className="error" role="alert">{error}</p>}
      {state === `run-saved-${bug.revision}` && (
        <p role="status" className={styles.confirmation}>Run saved. {bug.key} is now {bug.status}.</p>
      )}
      <div className={styles.layout}>
        <section className={`panel ${styles.procedure}`}>
          <h2>Reproduction steps</h2>
          <ol>
            {bug.steps.map((step, i) => <li key={step.id}><StepText step={step} number={i + 1} /></li>)}
          </ol>
        </section>
        <aside className={styles.rail}>
          <section className={`panel ${styles.context}`}>
            <h2>Environment</h2>
            <p>{bug.environment}</p>
            {bug.observation && <><h2>Observed behavior</h2><p>{bug.observation}</p></>}
          </section>
          <History path={path} />
        </aside>
      </div>
    </>
  )
}

export function BugDetail({ project }: { project: Project }) {
  return (
    <BugPage project={project}>
      {(bug, path) => <Detail initial={bug} path={path} />}
    </BugPage>
  )
}
