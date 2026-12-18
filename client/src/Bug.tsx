import type { ReactNode } from 'react'
import { ChartNoAxesColumnIncreasing, ChevronRight, Monitor } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router'
import { messageFor, useQuery } from './api'
import type { Bug, Project, Step } from './types'
import styles from './Bug.module.css'

export function BugPage({ project, children }: {
  project: Project
  children: (bug: Bug, path: string) => ReactNode
}) {
  const { bugId } = useParams()
  const { search } = useLocation()
  const projectPath = `/projects/${project.id}`
  const path = `${projectPath}/bugs/${encodeURIComponent(bugId ?? '')}`
  const { data, error, retry } = useQuery<Bug>(path)

  if (error) {
    return (
      <section className={styles.feedback}>
        <Link to={projectPath + search}>Back to issues</Link>
        <p role="alert">{messageFor(error)}</p>
        <button className="button" onClick={retry}>Retry</button>
      </section>
    )
  }
  if (!data) return <p role="status">Loading issue…</p>
  return children(data, path)
}

export function BugHeading({ bug, children, verifying = false }: {
  bug: Bug
  children: ReactNode
  verifying?: boolean
}) {
  const { search } = useLocation()
  const project = `/projects/${bug.projectId}`
  return (
    <header className={styles.heading} data-verifying={verifying || undefined}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to={project + search}>Issues</Link>
        <ChevronRight size={14} aria-hidden />
        {verifying ? (
          <>
            <Link className="mono" to={`${project}/bugs/${bug.id}${search}`}>{bug.key}</Link>
            <ChevronRight size={14} aria-hidden />
            <span aria-current="page">Verification</span>
          </>
        ) : <span className="mono" aria-current="page">{bug.key}</span>}
      </nav>
      <h1>{bug.title}</h1>
      <div className={styles.actions}>{children}</div>
      <div className={styles.meta}>
        <span className="status">{bug.status}</span>
        <span><ChartNoAxesColumnIncreasing size={16} aria-hidden />{bug.severity} severity</span>
        {verifying && <span><Monitor size={16} aria-hidden />{bug.environment}</span>}
      </div>
    </header>
  )
}

export function StepText({ step, number }: { step: Step, number: number }) {
  return (
    <div className={styles.step} id={`instruction-${step.id}`}>
      <span className={styles.number} aria-hidden>{number}</span>
      <div>
        <strong>{step.action}</strong>
        <p><span>Expected</span> {step.expected}</p>
      </div>
    </div>
  )
}
