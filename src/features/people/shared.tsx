import type { ReactNode } from 'react'
import { ApiError } from '../../services/api-client'

export function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: ReactNode }) {
  return <div className="form-field" data-invalid={!!error}><label id={htmlFor + '-label'} className="field-label mb-2" htmlFor={htmlFor}>{label}</label>{children}{error && <p id={htmlFor + '-error'} className="field-error" role="alert">{error}</p>}</div>
}
export function PeopleError({ error }: { error: unknown }) {
  return <p className="field-error" role="alert">{error instanceof ApiError && error.code === 'concurrency_conflict' ? `${error.message} Reload the latest record before trying again.` : error instanceof ApiError ? error.message : 'Unable to complete the request. Please try again.'}</p>
}
export function NoAccess() { return <section className="auth-panel"><p className="eyebrow">Workspace access</p><h1 className="text-3xl font-semibold">Access unavailable</h1><p className="mt-4 text-stone-600">Your account is not authorized to view this section.</p><p className="mt-3 text-sm text-stone-500">Contact your administrator if you need access.</p></section> }
