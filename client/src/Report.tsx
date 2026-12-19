import { useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { api, ApiError, messageFor } from './api'
import { BugPage } from './Bug'
import { LIMITS, SEVERITIES, type Bug, type Project } from './types'
import { useDraftGuard } from './useDraftGuard'
import styles from './Report.module.css'

export function Report({ project }: { project: Project }) {
  const { bugId } = useParams()
  const { search } = useLocation()
  if (!bugId) return <Editor project={project} />
  return (
    <BugPage project={project}>
      {(bug, path) => bug.status === 'Ready' || bug.status === 'Verified' ? (
        <section className={styles.locked}>
          <h1>Report locked</h1>
          <p>Use Revise procedure on {bug.key} to move it back to In progress before editing.</p>
          <Link className="button" to={path + search}>View issue</Link>
        </section>
      ) : <Editor project={project} bug={bug} />}
    </BugPage>
  )
}

type DraftStep = { id?: string, key: number, action: string, expected: string }

function Editor({ project, bug }: { project: Project, bug?: Bug }) {
  const list = `/projects/${project.id}`
  const path = bug ? `${list}/bugs/${bug.id}` : `${list}/bugs`
  const { search } = useLocation()
  const navigate = useNavigate()
  const [steps, setSteps] = useState<DraftStep[]>(() =>
    bug?.steps.map((step, key) => ({ ...step, key })) ?? [{ key: 0, action: '', expected: '' }])
  const nextKey = useRef(steps.length)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [uncertain, setUncertain] = useState(false)
  const saved = useDraftGuard(dirty, 'Leave this report and discard your unsaved changes?', busy)
  const back = (bug ? path : list) + search

  function updateSteps(next: DraftStep[], focusIndex: number) {
    setSteps(next)
    setDirty(true)
    setFields({})
    requestAnimationFrame(() => document.getElementById(`steps.${focusIndex}.action`)?.focus())
  }

  function move(index: number, offset: number) {
    const next = [...steps]
    const [step] = next.splice(index, 1)
    next.splice(index + offset, 0, step)
    updateSteps(next, index + offset)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || conflict) return
    const form = event.currentTarget
    const data = new FormData(form)
    const read = (name: string) => String(data.get(name) ?? '').trim()
    const invalid: Record<string, string> = {}
    for (const name of data.keys()) {
      if (name !== 'observation' && !read(name)) invalid[name] = 'Enter a value for this field.'
    }
    setError('')
    setFields(invalid)
    if (Object.keys(invalid).length) {
      document.getElementById(Object.keys(invalid)[0])?.focus()
      return
    }

    const body = {
      title: read('title'), environment: read('environment'),
      severity: read('severity'), observation: read('observation'),
      expectedRevision: bug?.revision,
      steps: steps.map(({ id }, index) => ({
        id, action: read(`steps.${index}.action`), expected: read(`steps.${index}.expected`),
      })),
    }
    setBusy(true)
    setUncertain(false)
    try {
      const result = await api<Bug>(path, { method: bug ? 'PATCH' : 'POST', body })
      if (!form.isConnected) return
      if (form.closest('[hidden]')) {
        setUncertain(!bug)
        setConflict(true)
        setError('Report saved. Open the issue list to see the latest version.')
        return
      }
      saved.current = true
      void navigate(`${list}/bugs/${result.id}${search}`, { replace: true })
    } catch (failure) {
      const unknown = !bug && (!(failure instanceof ApiError) || failure.status >= 500)
      setUncertain(unknown)
      if (unknown) setError('Couldn’t confirm whether the report was saved. Check the issue list before submitting again.')
      else if (failure instanceof ApiError && failure.status === 401) setError('Draft preserved. Review and submit again.')
      else setError(messageFor(failure))
      if (failure instanceof ApiError) {
        setConflict(failure.status === 409)
        if (failure.fields) {
          setFields(failure.fields)
          const first = Object.keys(failure.fields)[0]
          requestAnimationFrame(() => document.getElementById(first)?.focus())
        }
      }
    } finally {
      setBusy(false)
    }
  }

  function field(name: string, label: string, value: string | undefined, maxLength: number, rows = 1) {
    const properties = {
      className: 'field', id: name, name, maxLength, defaultValue: value, required: name !== 'observation',
      'aria-invalid': !!fields[name], 'aria-describedby': fields[name] ? name + '-error' : undefined,
    }
    return (
      <div className={styles.control}>
        <label htmlFor={name}>{label}</label>
        {rows > 1 ? <textarea {...properties} rows={rows} /> : <input {...properties} />}
        {fields[name] && <p className="error" id={name + '-error'} role="alert">{fields[name]}</p>}
      </div>
    )
  }

  return (
    <section className={styles.editor}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <Link to={list + search}>Issues</Link>
        <ChevronRight size={14} />
        {bug && <><Link to={back} className="mono">{bug.key}</Link><ChevronRight size={14} /></>}
        <span aria-current="page">{bug ? 'Edit report' : 'Report bug'}</span>
      </nav>
      <h1>{bug ? 'Edit report' : 'Report a bug'}</h1>
      <form onSubmit={submit} onChange={() => setDirty(true)}>
        <fieldset className={`panel ${styles.details}`} disabled={busy}>
          <legend className="srOnly">Report details</legend>
          {field('title', 'Title', bug?.title, LIMITS.title)}
          <div className={styles.row}>
            {field('environment', 'Environment', bug?.environment, LIMITS.environment)}
            <div className={styles.control}>
              <label htmlFor="severity">Severity</label>
              <select className="field" id="severity" name="severity" defaultValue={bug?.severity ?? 'Medium'}>
                {SEVERITIES.map(value => <option key={value}>{value}</option>)}
              </select>
            </div>
          </div>
          {field('observation', 'Observed behavior (optional)', bug?.observation, LIMITS.observation, 2)}
        </fieldset>
        <section className={`panel ${styles.steps}`}>
          <header>
            <h2>Reproduction steps</h2>
            <p className="muted">Write one action per step and describe what should happen.</p>
          </header>
          {steps.map((step, index) => (
            <fieldset key={step.key} disabled={busy}>
              <legend className="srOnly">Step {index + 1}</legend>
              <div className={styles.stepHeading}>
                <strong aria-hidden>Step {index + 1}</strong>
                <button type="button" aria-label={`Move step ${index + 1} up`}
                  disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
                <button type="button" aria-label={`Move step ${index + 1} down`}
                  disabled={index === steps.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
                <button type="button" disabled={steps.length === 1} aria-label={`Remove step ${index + 1}`}
                  onClick={() => updateSteps(steps.filter(s => s !== step), Math.min(index, steps.length - 2))}>
                  <Trash2 size={16} />
                </button>
              </div>
              {field(`steps.${index}.action`, 'Action', step.action, LIMITS.action, 2)}
              {field(`steps.${index}.expected`, 'Expected result', step.expected, LIMITS.expected, 2)}
            </fieldset>
          ))}
          <footer>
            <button className="button" type="button" disabled={busy || steps.length >= LIMITS.steps}
              onClick={() => updateSteps([...steps, { key: nextKey.current++, action: '', expected: '' }], steps.length)}>
              <Plus size={16} />Add step
            </button>
            <span role="status" className="muted">{steps.length} of {LIMITS.steps} steps</span>
          </footer>
        </section>
        {error && <p role="alert" className="error">{error}{' '}
          {conflict && bug && <a href={back} target="_blank" rel="noopener noreferrer">Review the current report in a new tab</a>}
          {uncertain && <a href={list} target="_blank" rel="noopener noreferrer">Check all project issues in a new tab</a>}
        </p>}
        <div className={styles.actions}>
          {!busy && <Link className="button" to={back}>Cancel</Link>}
          <button disabled={busy || conflict} className="button primary">
            {busy ? 'Saving…' : bug ? 'Save changes' : 'Report bug'}
          </button>
        </div>
      </form>
    </section>
  )
}
