import type { ErrorRequestHandler } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'

export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export function notFound() {
  return new HttpError(404, 'NOT_FOUND', 'That resource could not be found.')
}

export function conflict() {
  return new HttpError(409, 'STALE_REVISION', 'This report has changed. Check the latest version.')
}

export function objectId(value: unknown) {
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) throw notFound()
  return value
}

export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
})

export const pageSize = 12

function classify(error: unknown): HttpError {
  if (error instanceof HttpError) return error
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of error.issues) {
      const key = issue.path.join('.')
      if (key) fields[key] ??= issue.message
    }
    return new HttpError(400, 'VALIDATION', 'Check the submitted fields.', fields)
  }
  if (error && typeof error === 'object' && 'status' in error) {
    if (error.status === 413) return new HttpError(413, 'TOO_LARGE', 'The request is too large.')
    if (error.status === 400) return new HttpError(400, 'BAD_JSON', 'Invalid request body.')
    if (error.status === 415) return new HttpError(415, 'ENCODING', 'Unsupported request encoding.')
  }
  return new HttpError(500, 'INTERNAL', 'Something went wrong. Please try again.')
}

export const sendError: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) return next(error)
  const { status, code, message, fields } = classify(error)
  if (status >= 500) {
    console.error('Request failed', req.method, req.route?.path, error instanceof Error ? error.name : 'Unknown')
  }
  res.status(status).json({ error: { code, message, fields } })
}
