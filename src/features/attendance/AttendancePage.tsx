import { BsDate, BsDateField } from '../scheduling/BsDateField'
import { ApprovedLeaveSummary } from './ApprovedLeaveSummary'
import { EarlyCheckoutDialog } from './EarlyCheckoutDialog'
import { correctionsKey } from '../attendance-corrections/api'
import { Clock3 } from 'lucide-react'
import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../services/api-client'
import { useCurrentUser } from '../auth/api'
import { getEmployees } from '../people/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { attendanceInstant, attendanceKey, clockAttendance, completenessLabel, elapsed, getAttendanceHistory, getCurrentAttendance, missingCheckOutLink, type AttendanceRecord, type ClockAction } from './api'

const labels: Record<ClockAction, string> = { 'check-in': 'Check in', 'check-out': 'Check out' }

export function AttendancePage() {
  const { employeeId } = useParams()
  const { data: user } = useCurrentUser()
  const canRead = !!user?.permissions.some(permission => ['attendance.read.own', 'attendance.read.team', 'attendance.read.all'].includes(permission))
  if (!canRead) return <NoAccess />
  return <>
    <PageHeader eyebrow="Your workday" title={employeeId ? 'Employee attendance history' : 'Attendance'} description="Keep track of your workday, review your attendance and request a correction when something needs attention." />
    <nav aria-label="Attendance navigation" className="mt-5 flex flex-wrap gap-4 text-sm underline"><Link to="/app/attendance">My attendance</Link>{user?.permissions.some(permission => ['attendance.correction.create', 'attendance.correction.approve', 'attendance.correction.manage'].includes(permission)) && <Link to="/app/attendance-corrections">Attendance corrections</Link>}</nav>
    {!employeeId && user?.employeeId && user.permissions.includes('attendance.read.own') && <CurrentAttendance canWrite={user.permissions.includes('attendance.write.own')} canRequest={user.permissions.includes('attendance.correction.create')} />}
    {!employeeId && !user?.employeeId && <p className="auth-panel mt-6">Clocking requires a linked employee profile. Administrator accounts can review authorized employee histories below.</p>}
    {!employeeId && user?.permissions.some(permission => ['attendance.read.team', 'attendance.read.all'].includes(permission)) && <EmployeeHistorySearch />}
    {(employeeId || user?.employeeId) && <AttendanceHistory key={employeeId ?? 'own'} employeeId={employeeId ?? null} />}
  </>
}

function CurrentAttendance({ canWrite, canRequest }: { canWrite: boolean; canRequest: boolean }) {
  const client = useQueryClient()
  const current = useQuery({ queryKey: [...attendanceKey, 'current'], queryFn: ({ signal }) => getCurrentAttendance(signal), refetchInterval: 30_000 })
  const [earlyOpen, setEarlyOpen] = useState(false)
  const [submittedRequest, setSubmittedRequest] = useState<string | null>(null)
  const pendingKey = useRef<{ action: ClockAction; key: string } | null>(null)
  const [uncertain, setUncertain] = useState<ClockAction | null>(null)
  const clock = useMutation({
    retry: false,
    mutationFn: async (action: ClockAction) => {
      if (pendingKey.current && pendingKey.current.action !== action) throw new ApiError('Resolve the previous request before recording another action.')
      pendingKey.current ??= { action, key: crypto.randomUUID() }
      return clockAttendance(action, pendingKey.current.key)
    },
    onSuccess: async () => { pendingKey.current = null; setUncertain(null); await client.invalidateQueries({ queryKey: attendanceKey }) },
    onError: error => {
      if (error instanceof ApiError && error.status !== undefined && error.status < 500) {
        pendingKey.current = null
        setUncertain(null)
        void client.invalidateQueries({ queryKey: attendanceKey })
      } else setUncertain(pendingKey.current?.action ?? null)
    },
  })
  const open = !!current.data?.openSessionId
  const dayOff = !open && !!current.data?.weeklyOff
  const enabled: Record<ClockAction, boolean> = { 'check-in': current.data?.canCheckIn ?? false, 'check-out': open }
  return <section className="auth-panel mt-6" aria-labelledby="current-attendance-title">
    <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="feature-icon"><Clock3 size={22} aria-hidden="true" /></span><div><p className="eyebrow">Today at work</p><h2 id="current-attendance-title" className="text-xl font-semibold">Current session</h2></div></div><button className="secondary-button" type="button" disabled={clock.isPending} onClick={() => { void current.refetch() }}>Refresh attendance</button></div>
    {current.isPending && <p className="mt-5" role="status">Loading server attendance state…</p>}
    {current.isError && <PeopleError error={current.error} />}
    {current.data && <>
      <p className={'mt-4 font-medium ' + (dayOff ? 'text-red-700' : '')} role="status">{open ? 'Checked in' : dayOff ? 'Weekly day off' : 'No open work session'}</p>
      {dayOff && <p className="mt-2 text-sm text-stone-600">No check-in or check-out is needed today. The day is counted as present.</p>}
      {current.data.record && <p className="mt-2 text-sm text-stone-600">Working date: <BsDate value={current.data.record.workingDate} />, {current.data.record.workingDate} AD ({current.data.record.timeZoneId}). An overnight session remains attached to its original working date.</p>}
      {canWrite && !dayOff && <div className="mt-5 flex flex-wrap gap-3">{(Object.keys(labels) as ClockAction[]).map(action => <button key={action} className={action === 'check-in' ? 'primary-button' : 'secondary-button'} type="button" disabled={clock.isPending || !!uncertain || !enabled[action]} onClick={() => { if (action === 'check-out' && !current.data?.canCheckOut) setEarlyOpen(true); else clock.mutate(action) }}>{clock.isPending && clock.variables === action ? 'Recording…' : labels[action]}</button>)}</div>}
      {current.data.shiftName && <p className="mt-4 text-sm font-medium text-emerald-800">Assigned shift: {current.data.shiftName}</p>}
      {!dayOff && <p className="info-note mt-5">{current.data.shiftName ? 'Shift hours:' : 'Office hours:'} {current.data.officeStartTime}–{current.data.officeEndTime} ({current.data.timeZoneId ?? 'organization-local'}). Check-in opens at the start time. Before office end, Check out opens an approval request. Approval records checkout at your request submission time.{current.data.checkOutDeadlineTime && <> Check out by {current.data.checkOutDeadlineTime}; after that the day is marked absent and needs a missing check-out correction, which records check-out at {current.data.officeEndTime} if approved.</>} The server supplies all timestamps.</p>}
      {!open && current.data.record?.completeness === 'MissedCheckOut' && <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm" role="alert"><p className="font-medium text-amber-900">You did not check out in time, so this day is marked absent.</p><p className="mt-1 text-amber-900">If this was a mistake, request a correction. If it is approved, your check-out is recorded at {current.data.officeEndTime}.</p>{canRequest && current.data.record.sessions[0] && <Link className="mt-2 inline-block underline" to={missingCheckOutLink(current.data.record.workingDate, current.data.record.sessions[0].id)}>Request missing check-out correction</Link>}</div>}
      {!open && current.data.record && current.data.record.completeness !== 'MissedCheckOut' && <p className="mt-4 text-sm font-medium text-emerald-800">Attendance is complete for today. Another check-in is not allowed.</p>}
      {submittedRequest && <p className="info-note mt-4" role="status">Your early-checkout request has been submitted. <Link className="underline" to={'/app/attendance-corrections/' + submittedRequest}>View request status</Link></p>}
      {earlyOpen && open && current.data.record && <EarlyCheckoutDialog workingDate={current.data.record.workingDate} sessionId={current.data.openSessionId!} existing={current.data.earlyCheckoutRequest} canRequest={canRequest} onDismiss={() => setEarlyOpen(false)} onSubmitted={id => { setEarlyOpen(false); setSubmittedRequest(id); void client.invalidateQueries({ queryKey: attendanceKey }); void client.invalidateQueries({ queryKey: correctionsKey }) }} />}
      {current.data.record && <div className="attendance-time-card mt-5"><p className="field-label">Work elapsed</p><p className="mt-2 text-3xl font-semibold tracking-tight">{elapsed(current.data.record.workedSeconds)}</p></div>}
    </>}
    {clock.isError && <div className="mt-5"><PeopleError error={clock.error} />{uncertain && <><p className="mt-3 text-sm">The response was lost or unavailable. The action may already have been recorded. Retry the same request safely before another action.</p><button className="secondary-button mt-3" type="button" disabled={clock.isPending} onClick={() => clock.mutate(uncertain)}>Retry {labels[uncertain].toLowerCase()}</button></>}</div>}
  </section>
}

function EmployeeHistorySearch() {
  const { data: user } = useCurrentUser()
  const scope = user?.permissions.includes('attendance.read.all') ? 'all' : 'team'
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const employees = useQuery({ queryKey: [...attendanceKey, 'employees', scope, search], queryFn: ({ signal }) => getEmployees({ scope, search, status: '', departmentId: '', page: 1, pageSize: 20 }, signal) })
  return <section className="auth-panel mt-6" aria-labelledby="attendance-employees-title"><h2 id="attendance-employees-title" className="text-xl font-semibold">{scope === 'all' ? 'Employee histories' : 'My team histories'}</h2><form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setSearch(draft) }}><Field label="Search employee name or code" htmlFor="attendance-employee-search"><input id="attendance-employee-search" className="text-input" maxLength={100} value={draft} onChange={event => setDraft(event.target.value)} /></Field><button type="submit" className="secondary-button">Search histories</button></form>{employees.isPending && <p className="mt-4" role="status">Loading employees…</p>}{employees.isError && <PeopleError error={employees.error} />}<ul className="mt-4 space-y-2">{employees.data?.items.map(employee => <li key={employee.id}><Link className="underline" to={`/app/attendance/employees/${employee.id}`}>{employee.firstName} {employee.lastName} ({employee.employeeCode})</Link></li>)}</ul>{employees.data?.total === 0 && <p className="mt-4">No employees in this authorized scope.</p>}{employees.data && employees.data.total > employees.data.items.length && <p className="mt-3 text-sm text-stone-600">Showing the first 20 matches. Narrow your search to find another employee.</p>}</section>
}

function AttendanceHistory({ employeeId }: { employeeId: string | null }) {
  const { data: user } = useCurrentUser()
  const showEmployeeSummary = employeeId !== null && employeeId !== user?.employeeId
  const [draftFrom, setFrom] = useState<string | null>(null)
  const [draftTo, setTo] = useState<string | null>(null)
  const [filters, setFilters] = useState({ from: '', to: '', page: 1, pageSize: 20 })
  const query = useQuery({ queryKey: [...attendanceKey, 'history', employeeId, filters], queryFn: ({ signal }) => getAttendanceHistory(employeeId, filters, signal) })
  const from = draftFrom ?? query.data?.from ?? ''
  const to = draftTo ?? query.data?.to ?? ''
  const employee = query.data?.employee
  const validRange = !!from && !!to && to >= from && (Date.parse(to) - Date.parse(from)) / 86_400_000 <= 365
  return <section className="mt-8" aria-labelledby="attendance-history-title">
    {showEmployeeSummary && employee && <section className="auth-panel mb-7" aria-labelledby="attendance-employee-title"><div className="flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-center gap-4"><span className="feature-icon text-lg font-semibold" aria-hidden="true">{employee.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')}</span><div className="min-w-0"><p className="eyebrow">Viewing attendance for</p><h2 id="attendance-employee-title" className="break-words text-xl font-semibold">{employee.fullName}</h2><p className="mt-2 text-sm text-stone-600">Employee code: <strong className="font-semibold text-stone-800">{employee.employeeCode}</strong></p><p className="mt-1 break-all text-sm text-stone-600">{employee.workEmail}</p></div></div><StatusBadge value={employee.status} /></div></section>}
    {showEmployeeSummary && query.data && !employee && <p className="info-note mb-5" role="status">Employee details are unavailable. Reload the page to identify the employee before reviewing these records.</p>}
    <ApprovedLeaveSummary employeeId={employeeId} from={query.data?.from ?? ''} to={query.data?.to ?? ''} /><h2 id="attendance-history-title" className="text-2xl font-semibold">Session history</h2><form className="auth-panel mt-5 grid gap-5 sm:grid-cols-3" onSubmit={event => { event.preventDefault(); setFilters({ ...filters, from, to, page: 1 }) }}><BsDateField label="History from (BS)" id="attendance-from" picker required value={from} onChange={setFrom} /><BsDateField label="History to (BS, inclusive)" id="attendance-to" picker required value={to} onChange={setTo} /><div className="flex items-end"><button className="primary-button" type="submit" disabled={!validRange}>Load history</button></div></form><p className="mt-3 text-sm text-stone-600">The last 7 days, including today, load automatically. Choose another inclusive range of at most 366 days.</p>{query.isFetching && <p className="mt-5" role="status">Loading recorded attendance…</p>}{query.isError && <PeopleError error={query.error} />}{query.data && <><p className="mt-5 text-sm" role="status">{query.data.total} day record(s)</p><div className="mt-4 space-y-4">{query.data.items.map(record => <RecordDetails key={record.id} record={record} />)}</div>{query.data.items.length === 0 && <EmptyState>No attendance recorded in this range. Missing dates are not automatically classified as absences.</EmptyState>}<nav className="mt-5 flex flex-wrap items-center gap-4" aria-label="Attendance pagination"><button type="button" className="secondary-button" disabled={filters.page === 1 || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))}>Previous days</button><span>Page {query.data.page} of {Math.max(1, Math.ceil(query.data.total / query.data.pageSize))}</span><button type="button" className="secondary-button" disabled={filters.page * filters.pageSize >= query.data.total || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))}>Next days</button></nav></>}</section>
}

/** The Bikram Sambat date and local time, with the Gregorian form underneath. */
function BsInstant({ value, timeZone }: { value: string; timeZone: string }) {
  const at = new Date(value)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'medium', hourCycle: 'h23' }).format(at)
  return <><span className="font-medium"><BsDate value={day} />, {time}</span><span className="mt-1 block text-xs text-stone-500">{attendanceInstant(value, timeZone)}</span></>
}

export function RecordDetails({ record }: { record: AttendanceRecord }) {
  const { data: user } = useCurrentUser()
  const canRequest = user?.employeeId === record.employeeId && user.permissions.includes('attendance.correction.create')
  return <article className="auth-panel"><h3 className="text-lg font-semibold"><BsDate value={record.workingDate} /> · {completenessLabel(record.completeness)}</h3><p className="mt-2 text-sm text-stone-600">{record.workingDate} AD · {record.timeZoneId} · Work {elapsed(record.workedSeconds)}</p><ul className="mt-5 space-y-4">{record.sessions.map(session => <li className="rounded-lg border border-stone-200 p-4" key={session.id}><dl className="grid gap-4 sm:grid-cols-2"><div><dt className="field-label">Check-in</dt><dd className="mt-1"><BsInstant value={session.checkInAtUtc} timeZone={record.timeZoneId} /></dd></div><div><dt className="field-label">Check-out</dt><dd className="mt-1">{session.missedCheckOutAtUtc && !session.checkOutAtUtc ? `Missed (not checked out by ${attendanceInstant(session.missedCheckOutAtUtc, record.timeZoneId)})` : session.checkOutAtUtc ? <BsInstant value={session.checkOutAtUtc} timeZone={record.timeZoneId} /> : attendanceInstant(null, record.timeZoneId)}</dd></div></dl><p className="mt-3 text-xs text-stone-600">Source: {session.source}</p>{canRequest && session.missedCheckOutAtUtc && !session.checkOutAtUtc && <Link className="mt-4 mr-4 inline-block text-sm font-medium underline" to={missingCheckOutLink(record.workingDate, session.id)}>Request missing check-out correction</Link>}{canRequest && <Link className="mt-4 inline-block text-sm underline" to={`/app/attendance-corrections/new?workingDate=${record.workingDate}&sessionId=${session.id}`}>Request correction for this session</Link>}</li>)}</ul></article>
}
