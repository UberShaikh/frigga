import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Box, ChartNoAxesColumnIncreasing, ChevronLeft, ChevronRight, ClipboardList, Plus, Search } from 'lucide-react'
import { api, ApiError, messageFor, useQuery } from './api'
import { useDraftGuard } from './useDraftGuard'
import { STATUSES, type Bug, type Project } from './types'
import styles from './Projects.module.css'

type CreateProjectProps = {
  first: boolean
  onCreated: (project: Project) => void
}

export function CreateProject({ first, onCreated }: CreateProjectProps) {
  const [key, setKey] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [keyError, setKeyError] = useState('')
  const [checkProjects, setCheckProjects] = useState(false)
  const saved = useDraftGuard(false, '', pending)

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const name = new FormData(form).get('name')
    setPending(true)
    setCheckProjects(false)
    setError('')
    setKeyError('')
    try {
      const project = await api<Project>('/projects', { method: 'POST', body: { name, key } })
      if (!form.isConnected) return
      // A different tab may have changed the session while the write was in flight.
      if (form.closest('[hidden]')) {
        setCheckProjects(true)
        setError('Project created. Check your projects to open it.')
        return
      }
      saved.current = true
      onCreated(project)
    } catch (failure) {
      const uncertain = !(failure instanceof ApiError) || failure.status >= 500
      setCheckProjects(uncertain || failure.status === 409)
      if (failure instanceof ApiError && (failure.status === 409 || failure.fields?.key)) {
        setKeyError(failure.fields?.key ?? failure.message)
        const input = form.elements.namedItem('key')
        if (input instanceof HTMLInputElement) input.focus()
      } else {
        setError(uncertain ? 'Couldn’t confirm creation. Check your projects before retrying.' : messageFor(failure))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <section className={styles.create}>
      <Box aria-hidden size={26} />
      <h1>{first ? 'Create your first project' : 'Create project'}</h1>
      <p className="muted">Keep bug reports and verification history together for one app or service.</p>
      <form className={`panel ${styles.projectForm}`} onSubmit={create}>
        <label>Project name
          <input className="field" name="name" placeholder="Storefront" required
            pattern=".*\S.*" maxLength={60} readOnly={pending} />
        </label>
        <div>
          <label>Project key
            <input className="field mono" name="key" placeholder="SHOP" required minLength={2} maxLength={8}
              pattern="[A-Z][A-Z0-9]{1,7}" readOnly={pending} value={key} aria-invalid={!!keyError}
              aria-describedby={keyError ? 'key-error key-hint' : 'key-hint'}
              onChange={event => { setKey(event.target.value.toUpperCase()); setKeyError('') }} />
          </label>
          {keyError && <p className="error" role="alert" id="key-error">{keyError}</p>}
          <p id="key-hint" className="muted">
            Use 2–8 letters or digits, starting with a letter. This permanent prefix appears on every bug,
            like <span className="mono">{key || 'SHOP'}-1</span>.
          </p>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        {checkProjects && <a href="/" target="_blank" rel="noopener noreferrer">Check projects in a new tab</a>}
        <div className={styles.formActions}>
          {!first && !pending && <Link className="button" to="/">Cancel</Link>}
          <button className="button primary" disabled={pending}>{pending ? 'Creating…' : 'Create project'}</button>
        </div>
      </form>
    </section>
  )
}

type IssueRow = Pick<Bug, 'id' | 'key' | 'title' | 'severity' | 'status' | 'updatedAt'>
type IssuePage = { items: IssueRow[], page: number, pageSize: number, total: number }

export function Issues({ project }: { project: Project }) {
  const { search } = useLocation()
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.trim().slice(0, 160) ?? ''
  const [searchText, setSearchText] = useState(query)
  useEffect(() => setSearchText(query), [query])
  const status = STATUSES.find(value => value === params.get('status')) ?? ''
  const page = Number(params.get('page'))
  const path = `/projects/${project.id}/bugs`

  const filters = new URLSearchParams()
  if (query) filters.set('q', query)
  if (status) filters.set('status', status)
  if (Number.isInteger(page) && page > 1 && page <= 10000) filters.set('page', String(page))
  const { data, error, retry } = useQuery<IssuePage>(path + '?' + filters)

  function filter(name: 'q' | 'status', value: string) {
    filters.delete('page')
    if (value) filters.set(name, value)
    else filters.delete(name)
    setParams(filters)
  }

  function changePage(target: number) {
    filters.set('page', String(target))
    setParams(filters)
    window.scrollTo(0, 0)
  }

  const canReset = !!(query || status || page > 1)
  const empty = data && !data.items.length
  const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <>
      <header className={styles.heading}>
        <h1>{project.name}</h1>
        <Link to={path + '/new' + search} className="button primary"><Plus size={17} />Report bug</Link>
      </header>
      <div className={styles.filters}>
        <form role="search" onSubmit={event => {
          event.preventDefault()
          filter('q', searchText.trim())
        }}>
          <input type="search" name="q" maxLength={160} className="field"
            aria-label="Search issues by key or title" placeholder="Search by key or title"
            value={searchText} onChange={event => {
              setSearchText(event.target.value)
              if (query && !event.target.value) filter('q', '')
            }} />
          <button type="submit" aria-label="Search"><Search size={17} /></button>
        </form>
        <select className="field" aria-label="Filter by status" value={status}
          onChange={event => filter('status', event.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map(state => <option key={state}>{state}</option>)}
        </select>
        {(query || status) && data && !empty && (
          <button className="link" onClick={() => setParams({})}>Clear filters</button>
        )}
        {data && <span className="muted" role="status">{data.total} {data.total === 1 ? 'issue' : 'issues'}</span>}
      </div>
      <section className={`panel ${styles.issues}`} aria-label="Issues">
        {error ? (
          <div className={styles.empty}>
            <p role="alert">{messageFor(error)}</p>
            <button className="button" onClick={retry}>Retry</button>
          </div>
        ) : !data ? (
          <p className={styles.empty} role="status">Loading issues…</p>
        ) : empty ? (
          <div className={styles.empty}>
            <ClipboardList size={26} aria-hidden />
            <h2>{canReset ? 'No matching bugs' : 'No bugs reported'}</h2>
            {canReset ? <button className="button" onClick={() => setParams({})}>Clear filters</button>
              : <p className="muted">Use Report bug to document your first issue and its reproduction steps.</p>}
          </div>
        ) : (
          <>
            <table>
              <thead>
                <tr><th>Key</th><th>Title</th><th>Severity</th><th>Status</th><th>Updated</th></tr>
              </thead>
              <tbody>
                {data.items.map(bug => (
                  <tr key={bug.id}>
                    <td className="mono">{bug.key}</td>
                    <td><Link to={path + '/' + bug.id + search}>{bug.title}</Link></td>
                    <td><span className={styles.severity}>
                      <ChartNoAxesColumnIncreasing size={15} aria-hidden />{bug.severity}
                      <span className="srOnly"> severity</span>
                    </span></td>
                    <td><span className="status">{bug.status}</span></td>
                    <td><time dateTime={bug.updatedAt}>{dateFormat.format(new Date(bug.updatedAt))}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.total > data.pageSize && (
              <nav aria-label="Issue pages" className={styles.pagination}>
                <button className="button" disabled={data.page === 1} onClick={() => changePage(data.page - 1)}>
                  <ChevronLeft size={14} />Previous
                </button>
                <span>Page {data.page} of {Math.ceil(data.total / data.pageSize)}</span>
                <button className="button" disabled={data.page * data.pageSize >= data.total}
                  onClick={() => changePage(data.page + 1)}>Next<ChevronRight size={14} /></button>
              </nav>
            )}
          </>
        )}
      </section>
    </>
  )
}
