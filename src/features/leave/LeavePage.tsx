import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { BsDate } from '../scheduling/BsDateField'
import { getMyBalances, getRequests, leaveKey, requestStatuses, type RequestScope } from './api'
import { leaveLabel, leaveUnits } from './format'
import { LeaveBalances, LeaveAllowanceSection } from './LeaveBalances'

export function LeavePage() {
  const { data: user } = useCurrentUser()
  const permissions = user?.permissions ?? []
  const scopes: RequestScope[] = []
  if (permissions.some(permission => ['leave.read.all', 'leave.request.manage'].includes(permission))) scopes.push('all')
  if (user?.employeeId && permissions.includes('leave.read.team')) scopes.push('team')
  if (user?.employeeId && permissions.some(permission => ['leave.read.own', 'leave.request.create'].includes(permission))) scopes.push('own')
  const [scope, setScope] = useState<RequestScope | null>(null)
  const [status, setStatus] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [page, setPage] = useState(1)
  const currentScope = scope && scopes.includes(scope) ? scope : scopes[0] ?? 'own'
  const filters = { scope: currentScope, status: filterStatus, page, pageSize: 20 }
  const query = useQuery({ queryKey: [...leaveKey, 'requests', filters], queryFn: ({ signal }) => getRequests(filters, signal), enabled: scopes.length > 0 })
  const balances = useQuery({ queryKey: [...leaveKey, 'balances'], queryFn: ({ signal }) => getMyBalances(signal), enabled: !!user?.employeeId && scopes.includes('own') })
  if (!scopes.length) return <NoAccess />
  return <>
    <PageHeader eyebrow="Time away" title="Leave requests" description="Request time away and follow the administrator’s decision." actions={user?.employeeId && permissions.includes('leave.request.create') ? <Link className="primary-button" to="/app/leave/new">Request leave</Link> : undefined} />
    <div className="sheet mt-6">
    {user?.employeeId && scopes.includes('own') && <div className="auth-panel"><LeaveBalances balances={balances.data} isLoading={balances.isLoading} error={balances.error} /></div>}
    {permissions.includes('leave.manage') && <LeaveAllowanceSection />}
    </div>
    <form className="mt-6 flex flex-wrap items-end gap-4" onSubmit={event => { event.preventDefault(); setFilterStatus(status); setPage(1) }}><Field label="Request scope" htmlFor="leave-scope"><select id="leave-scope" className="text-input" value={currentScope} onChange={event => { setScope(event.target.value as RequestScope); setPage(1) }}>{scopes.map(value => <option key={value} value={value}>{value === 'own' ? 'My requests' : value === 'team' ? 'My team' : 'All requests (HR)'}</option>)}</select></Field><Field label="Request status" htmlFor="leave-status"><select className="text-input" id="leave-status" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{requestStatuses.map(value => <option key={value} value={value}>{leaveLabel(value)}</option>)}</select></Field><button className="secondary-button" type="submit" disabled={query.isFetching}>Apply filters</button><button className="secondary-button" type="button" disabled={query.isFetching} onClick={() => { void query.refetch() }}>Refresh requests</button></form>
    {query.isFetching && <p className="mt-5" role="status">Loading leave requests…</p>}{query.isError && <PeopleError error={query.error} />}
    <ul className="sheet mt-4">{query.data?.items.map(request => <li className="auth-panel flex flex-wrap items-center justify-between gap-3" key={request.id}><div className="min-w-0">{currentScope !== 'own' && <p className="eyebrow !mb-1">{request.employeeName} · {request.employeeCode}</p>}<h2 className="text-base font-semibold"><BsDate value={request.startDate} />{request.endDate !== request.startDate && <> → <BsDate value={request.endDate} /></>}</h2><p className="mt-1 text-sm text-stone-600">{request.leaveTypeName ? request.leaveTypeName + ' · ' : ''}{request.dayPart === 'Full' ? 'Full day(s)' : request.dayPart + ' half day'} · {leaveUnits(request.requestedDays)} requested day(s)</p></div><div className="flex flex-wrap items-center gap-4"><StatusBadge value={request.status}>{leaveLabel(request.status)}</StatusBadge><Link className="secondary-button" to={'/app/leave/requests/' + request.id}>Review request</Link></div></li>)}</ul>
    {query.data?.items.length === 0 && <EmptyState>No leave requests in this scope and status.</EmptyState>}
    {query.data && <nav className="mt-6 flex flex-wrap items-center gap-4" aria-label="Leave request pagination"><button className="secondary-button" disabled={page === 1 || query.isFetching} onClick={() => setPage(value => value - 1)}>Previous requests</button><span className="text-sm">Page {page} of {Math.max(1, Math.ceil(query.data.total / 20))}</span><button className="secondary-button" disabled={page * 20 >= query.data.total || query.isFetching} onClick={() => setPage(value => value + 1)}>Next requests</button></nav>}
    <p className="mt-5 text-xs text-stone-500">Rejected dates remain normal working dates. Attendance follows actual check-in and checkout; a rejection does not automatically create absence or unpaid leave.</p>
  </>
}
