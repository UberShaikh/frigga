export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const
export const STATUSES = ['Open', 'In progress', 'Ready', 'Verified', 'Reopened'] as const
export const LIMITS = {
  title: 160, environment: 160, observation: 2000, action: 500, expected: 500,
  steps: 30, build: 80, note: 1000,
}

export type Severity = (typeof SEVERITIES)[number]
export type Status = (typeof STATUSES)[number]
export type Outcome = 'Pass' | 'Fail' | 'Blocked'

export interface User {
  id: string
  email: string
}

export interface Project {
  id: string
  name: string
  key: string
}

export interface Step {
  id: string
  action: string
  expected: string
}

export interface Bug {
  id: string
  projectId: string
  key: string
  title: string
  severity: Severity
  environment: string
  observation: string
  status: Status
  revision: number
  steps: Step[]
  updatedAt: string
}

export interface VerificationRun {
  id: string
  bugId: string
  key: string
  title: string
  environment: string
  build: string
  tester: string
  createdAt: string
  verdict: 'Passed' | 'Failed'
  steps: (Step & { outcome: Outcome, note: string })[]
}
