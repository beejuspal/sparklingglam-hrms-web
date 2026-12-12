import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { correctionsKey, correctionLabel, correctionStatuses, getCorrections, type CorrectionScope } from './api'

export function CorrectionsPage() {
  const { data: user } = useCurrentUser()
  const scopes: CorrectionScope[] = []
  if (user?.permissions.includes('attendance.correction.manage')) scopes.push('all')
  if (user?.permissions.includes('attendance.correction.approve') && user.permissions.includes('attendance.correction.manage')) scopes.push('assigned')
  if (user?.permissions.includes('attendance.correction.create')) scopes.push('own')
  const [filters, setFilters] = useState({ scope: scopes[0] ?? 'own', status: '', page: 1, pageSize: 20 })
  const [status, setStatus] = useState('')
  const requests = useQuery({ queryKey: [...correctionsKey, 'list', filters], queryFn: ({ signal }) => getCorrections(filters, signal), enabled: scopes.length > 0 })
  if (scopes.length === 0) return <NoAccess />
  return <>
    <PageHeader eyebrow="Requests & approvals" title="Attendance corrections" description="A clear view of attendance requests and the decisions they need. Review the details, follow progress and keep every correction accounted for." />
    <nav className="mt-5 flex flex-wrap gap-4 text-sm underline" aria-label="Correction navigation"><Link to="/app/attendance">Attendance</Link>{user?.employeeId && user.permissions.includes('attendance.correction.create') && <Link to="/app/attendance-corrections/new">Request correction</Link>}</nav>
    <form className="auth-panel mt-6 flex flex-wrap items-end gap-5" onSubmit={event => { event.preventDefault(); setFilters(previous => ({ ...previous, status, page: 1 })) }}>
      <Field label="Correction scope" htmlFor="correction-list-scope"><select id="correction-list-scope" className="text-input" value={filters.scope} onChange={event => setFilters(previous => ({ ...previous, scope: event.target.value as CorrectionScope, page: 1 }))}>{scopes.map(scope => <option value={scope} key={scope}>{scope === 'all' ? 'All requests' : scope === 'assigned' ? 'To review' : 'My requests'}</option>)}</select></Field>
      <Field label="Correction status" htmlFor="correction-list-status"><select id="correction-list-status" className="text-input" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{correctionStatuses.map(value => <option value={value} key={value}>{correctionLabel(value)}</option>)}</select></Field>
      <button className="primary-button" type="submit">Filter corrections</button>
      <button className="secondary-button" type="button" onClick={() => { void requests.refetch() }}>Refresh requests</button>
    </form>
    {requests.isFetching && <p className="mt-5" role="status">Loading authorized requests…</p>}{requests.isError && <PeopleError error={requests.error} />}
    {requests.data && <><p className="mt-5 text-sm" role="status">{requests.data.total} request(s)</p><ul className="mt-4 space-y-4">{requests.data.items.map(request => <li className="auth-panel !p-5" key={request.id}><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-semibold"><Link className="underline" to={`/app/attendance-corrections/${request.id}`}>{request.workingDate} · {correctionLabel(request.type)}</Link></h2><p className="mt-2 font-medium">{request.employeeName} ({request.employeeCode})</p><p className="mt-2 text-sm"><StatusBadge value={request.status}>{correctionLabel(request.status)}</StatusBadge> · revision {request.revision}{request.isDelegated ? ' · Reassigned by HR' : ''}</p><p className="mt-3 break-words text-sm text-stone-600">{request.reason}</p></div><Link className="secondary-button" to={`/app/attendance-corrections/${request.id}`}>Review request</Link></div></li>)}</ul>{requests.data.items.length === 0 && <EmptyState>No requests in this authorized scope and status.</EmptyState>}<nav className="mt-5 flex flex-wrap items-center gap-4" aria-label="Correction pagination"><button className="secondary-button" type="button" disabled={filters.page === 1 || requests.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))}>Previous requests</button><span>Page {requests.data.page} of {Math.max(1, Math.ceil(requests.data.total / requests.data.pageSize))}</span><button className="secondary-button" type="button" disabled={filters.page * filters.pageSize >= requests.data.total || requests.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))}>Next requests</button></nav></>}
  </>
}
