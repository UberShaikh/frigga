import { useCallback, useEffect, useState } from 'react'

interface Options {
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  signal?: AbortSignal
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(status: number, message: string, code: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export function messageFor(error: unknown) {
  return error instanceof ApiError ? error.message : 'Could not reach ReCheck. Check your connection.'
}

export function api<T>(path: string, options?: Options): Promise<T>
export async function api(path: string, options: Options = {}): Promise<unknown> {
  const { method = 'GET', body, signal } = options
  const response = await fetch('/api' + path, {
    method,
    signal,
    credentials: 'same-origin',
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('session-expired'))
    }
    const payload = await response.json().catch(() => null)
    const error = payload?.error
    throw new ApiError(response.status, error?.message ?? 'Request failed. Please try again.',
      error?.code ?? 'REQUEST_FAILED', error?.fields)
  }
  return response.status === 204 ? undefined : response.json()
}

interface Result<T> {
  path: string
  attempt: number
  data?: T
  error?: Error
}

export function useQuery<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T>>()
  const retry = useCallback(() => setAttempt(previous => previous + 1), [])

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const signal = controller.signal
    api<T>(path, { signal }).then(
      data => { if (!signal.aborted) setResult({ path, attempt, data }) },
      error => { if (!signal.aborted) setResult({ path, attempt, error }) },
    )
    return () => controller.abort()
  }, [path, attempt])

  const active = result?.path === path && result.attempt === attempt ? result : undefined
  const unauthorized = active?.error instanceof ApiError && active.error.status === 401
  useEffect(() => {
    if (!unauthorized || path.startsWith('/auth/')) return
    window.addEventListener('recheck:reauthenticated', retry)
    return () => window.removeEventListener('recheck:reauthenticated', retry)
  }, [path, retry, unauthorized])
  return { data: active?.data, error: active?.error, loading: Boolean(path && !active), retry }
}
