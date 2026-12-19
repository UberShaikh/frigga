import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router'
import { Box, ChevronDown, LogOut } from 'lucide-react'
import { api, ApiError, messageFor, useQuery } from './api'
import type { Project, User } from './types'
import { Auth, Brand } from './Auth'
import { CreateProject, Issues } from './Projects'
import { Report } from './Report'
import { BugDetail } from './BugDetail'
import { Run } from './Run'
import styles from './App.module.css'

export function App() {
  const [user, setUser] = useState<User | null>()
  const [expired, setExpired] = useState(false)
  const [accountChanged, setAccountChanged] = useState(false)
  const activeUserId = useRef<string | undefined>(undefined)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState('')
  const channel = useRef<BroadcastChannel | null>(null)
  const request = useRef<AbortController | null>(null)
  const previous = useRef<string | undefined>(undefined)
  const { pathname } = useLocation()

  const acceptSession = useCallback((next: User | null) => {
    // A different tab can replace the cookie while this tab still has unsaved work.
    const switching = next && activeUserId.current && next.id !== activeUserId.current
    const keepDraft = switching && !window.dispatchEvent(new Event('recheck:account-change', { cancelable: true }))
    setAccountChanged(Boolean(keepDraft))
    setExpired(Boolean(keepDraft))
    setError('')
    if (!keepDraft) {
      activeUserId.current = next?.id
      setUser(next)
    }
  }, [])

  const check = useCallback(async (hide: boolean) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    if (hide) setChecking(true)
    try {
      const current = await api<User>('/auth/me', { signal: controller.signal })
      if (controller.signal.aborted) return
      acceptSession(current)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) {
        setAccountChanged(false)
        setExpired(true)
        setError('')
      } else {
        setError(messageFor(failure))
      }
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }, [acceptSession])

  useEffect(() => {
    const changes = new BroadcastChannel('recheck-session')
    channel.current = changes
    changes.onmessage = () => void check(true)
    function onFocus() { void check(false) }
    function expire() { setExpired(true) }
    void check(true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('session-expired', expire)
    return () => {
      changes.close()
      request.current?.abort()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('session-expired', expire)
    }
  }, [check])

  useEffect(() => {
    if (expired) previous.current = user?.id
    else {
      if (user && previous.current === user.id) window.dispatchEvent(new Event('recheck:reauthenticated'))
      previous.current = undefined
    }
  }, [expired, user])

  function changeSession(next: User | null) {
    request.current?.abort()
    acceptSession(next)
    setChecking(false)
    channel.current?.postMessage('changed')
  }

  if (user === null && pathname !== '/') return <Navigate to="/" replace />

  return (
    <>
      {checking ? <p className={styles.feedback} role="status">Checking session…</p> : error ? (
        <main className={styles.feedback}>
          <p role="alert">{error}</p>
          <button className="button" onClick={() => check(true)}>Retry</button>
        </main>
      ) : (!user || expired) && <Auth expired={!!user} accountChanged={accountChanged} onSuccess={changeSession} />}
      {user && (
        <div hidden={checking || expired || !!error} key={user.id}>
          <Workspace user={user} onSignOut={() => changeSession(null)} />
        </div>
      )}
    </>
  )
}

type WorkspaceProps = { user: User, onSignOut: () => void }

function Account({ user, onSignOut }: WorkspaceProps) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function signOut() {
    if (!window.dispatchEvent(new Event('recheck:before-signout', { cancelable: true }))) return
    setPending(true)
    try {
      await api<void>('/auth/logout', { method: 'POST' })
      onSignOut()
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onSignOut()
      else setError(messageFor(failure))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <button className={styles.profile} popoverTarget="account" aria-label="Account menu">
        <span>{user.email.slice(0, 2).toUpperCase()}</span>
        <ChevronDown size={14} />
      </button>
      <div id="account" popover="auto" className={`panel ${styles.menu}`}>
        <span className="muted">{user.email}</span>
        <button className="button" disabled={pending} onClick={signOut}>
          <LogOut size={16} /> {pending ? 'Signing out…' : 'Sign out'}
        </button>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
    </>
  )
}

function Workspace({ user, onSignOut }: WorkspaceProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const match = useMatch('/projects/:projectId/*')
  const { data: projects, error, retry } = useQuery<Project[]>('/projects')
  const project = projects?.find(p => p.id === match?.params.projectId)
  const home = projects?.[0] ? `/projects/${projects[0].id}` : '/projects/new'

  function openProject(created: Project) {
    retry()
    navigate(`/projects/${created.id}`, { replace: true })
  }

  return (
    <>
      <header className={styles.header}>
        <div className={`workspace ${styles.bar}`}>
          <Link to={project ? `/projects/${project.id}` : '/'}><Brand /></Link>
          {projects && projects.length > 0 && (
            <label className={styles.switcher}>
              <Box size={17} />
              <span>{project?.name ?? 'Projects'}</span>
              <ChevronDown size={14} />
              <select aria-label="Switch project" value={project?.id ?? ''}
                onChange={event => navigate('/projects/' + event.target.value)}>
                {!project && <option value="" disabled>Switch project</option>}
                {projects.map(item => <option key={item.id} value={item.id}>{item.name} ({item.key})</option>)}
                <option value="new">+ Create project</option>
              </select>
            </label>
          )}
          <Account user={user} onSignOut={onSignOut} />
        </div>
      </header>
      <main className={`workspace ${styles.content}`}>
        {error ? (
          <div className={styles.feedback}>
            <p role="alert">{messageFor(error)}</p>
            <button className="button" onClick={retry}>Retry</button>
          </div>
        ) : !projects ? (
          <p role="status">Loading projects…</p>
        ) : (
          <Routes key={pathname}>
            <Route path="/" element={<Navigate to={home} replace />} />
            <Route path="/projects/new" element={<CreateProject onCreated={openProject} first={!projects.length} />} />
            {project && (
              <Route path="/projects/:projectId">
                <Route index element={<Issues project={project} />} />
                <Route path="bugs/new" element={<Report project={project} />} />
                <Route path="bugs/:bugId/edit" element={<Report project={project} />} />
                <Route path="bugs/:bugId" element={<BugDetail project={project} />} />
                <Route path="bugs/:bugId/verify" element={<Run project={project} />} />
              </Route>
            )}
            <Route path="*" element={
              <section className={styles.feedback}>
                <h1>Page unavailable</h1>
                <p>The link may have changed or you may not have access to this project.</p>
                <Link className="button" to={home}>Go to workspace</Link>
              </section>
            } />
          </Routes>
        )}
      </main>
    </>
  )
}
