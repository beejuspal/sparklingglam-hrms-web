import { BsDate, BsDateField } from '../scheduling/BsDateField'
import { ApprovedLeaveSummary } from './ApprovedLeaveSummary'
import { EarlyCheckoutDialog } from './EarlyCheckoutDialog'
import { correctionsKey } from '../attendance-corrections/api'
import { Clock3, RotateCw } from 'lucide-react'
import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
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
  const canCorrect = user?.permissions.some(permission => ['attendance.correction.create', 'attendance.correction.approve', 'attendance.correction.manage'].includes(permission))
  return <>
    <PageHeader eyebrow="Your workday" title={employeeId ? 'Employee attendance history' : 'Attendance'} back={employeeId ? { to: '/app/attendance', label: 'My attendance' } : undefined}
      actions={canCorrect ? <Link className="secondary-button" to="/app/attendance-corrections">Attendance corrections</Link> : undefined} />
    {!employeeId && user?.employeeId && user.permissions.includes('attendance.read.own') && <CurrentAttendance canWrite={user.permissions.includes('attendance.write.own')} canRequest={user.permissions.includes('attendance.correction.create')} />}
    {!employeeId && !user?.employeeId && <p className="info-note mt-6">Clocking requires a linked employee profile. Administrator accounts can review authorized employee histories below.</p>}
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
  const record = current.data?.record
  const zone = record?.timeZoneId ?? current.data?.timeZoneId ?? 'Asia/Kathmandu'
  const firstIn = record?.sessions[0]?.checkInAtUtc
  const lastOut = record?.sessions.at(-1)?.checkOutAtUtc
  return <section className="auth-panel mt-6" aria-labelledby="current-attendance-title">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="feature-icon"><Clock3 size={22} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="current-attendance-title" className="eyebrow !mb-1">Today{current.data?.workingDate && <> · <BsDate value={current.data.workingDate} /></>}</h2>
          {current.data && <p className={'text-xl font-semibold ' + (dayOff ? 'text-red-700' : '')} role="status">{open ? 'Checked in' : dayOff ? 'Weekly day off' : 'No open work session'}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {canWrite && current.data && !dayOff && (Object.keys(labels) as ClockAction[]).map(action => <button key={action} className={action === 'check-in' ? 'primary-button' : 'secondary-button'} type="button" disabled={clock.isPending || !!uncertain || !enabled[action]} onClick={() => { if (action === 'check-out' && !current.data?.canCheckOut) setEarlyOpen(true); else clock.mutate(action) }}>{clock.isPending && clock.variables === action ? 'Recording…' : labels[action]}</button>)}
        <button className="secondary-button" type="button" aria-label="Refresh attendance" title="Refresh attendance" disabled={clock.isPending} onClick={() => { void current.refetch() }}><RotateCw size={16} aria-hidden="true" /></button>
      </div>
    </div>
    {current.isPending && <p className="mt-4" role="status">Loading server attendance state…</p>}
    {current.isError && <PeopleError error={current.error} />}
    {current.data && <>
      {dayOff && <p className="mt-3 text-sm text-stone-600">No check-in or check-out is needed today. The day is counted as present.</p>}
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-stone-100 pt-4 sm:grid-cols-4">
        {!dayOff && <Fact label={current.data.shiftName ? 'Shift hours' : 'Office hours'}>{current.data.officeStartTime}–{current.data.officeEndTime}</Fact>}
        <Fact label="Check-in">{firstIn ? clockTime(firstIn, zone) : '—'}</Fact>
        <Fact label="Check-out">{lastOut ? clockTime(lastOut, zone) : '—'}</Fact>
        <Fact label="Work elapsed">{record ? elapsed(record.workedSeconds) : '—'}</Fact>
      </dl>
      {current.data.shiftName && <p className="mt-3 text-sm text-stone-600">Assigned shift: {current.data.shiftName}</p>}
      {!open && record?.completeness === 'MissedCheckOut' && <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm" role="alert"><p className="font-medium text-amber-900">You did not check out in time, so this day is marked absent.</p><p className="mt-1 text-amber-900">If this was a mistake, request a correction. If it is approved, your check-out is recorded at {current.data.officeEndTime}.</p>{canRequest && record.sessions[0] && <Link className="mt-2 inline-block underline" to={missingCheckOutLink(record.workingDate, record.sessions[0].id)}>Request missing check-out correction</Link>}</div>}
      {!open && record && record.completeness !== 'MissedCheckOut' && <p className="mt-4 text-sm font-medium text-emerald-800">Attendance is complete for today. Another check-in is not allowed.</p>}
      {submittedRequest && <p className="info-note mt-4" role="status">Your early-checkout request has been submitted. <Link className="underline" to={'/app/attendance-corrections/' + submittedRequest}>View request status</Link></p>}
      {earlyOpen && open && record && <EarlyCheckoutDialog workingDate={record.workingDate} sessionId={current.data.openSessionId!} existing={current.data.earlyCheckoutRequest} canRequest={canRequest} onDismiss={() => setEarlyOpen(false)} onSubmitted={id => { setEarlyOpen(false); setSubmittedRequest(id); void client.invalidateQueries({ queryKey: attendanceKey }); void client.invalidateQueries({ queryKey: correctionsKey }) }} />}
      {!dayOff && <details className="mt-4 text-sm text-stone-600"><summary className="cursor-pointer font-medium">How check-in and check-out work</summary><p className="mt-2">Check-in opens at the start time ({current.data.timeZoneId ?? 'organization-local'}). Before office end, Check out opens an approval request. Approval records checkout at your request submission time.{current.data.checkOutDeadlineTime && <> Check out by {current.data.checkOutDeadlineTime}; after that the day is marked absent and needs a missing check-out correction, which records check-out at {current.data.officeEndTime} if approved.</>} The server supplies all timestamps.{record && <> An overnight session stays on the day it started.</>}</p></details>}
    </>}
    {clock.isError && <div className="mt-4"><PeopleError error={clock.error} />{uncertain && <><p className="mt-3 text-sm">The response was lost or unavailable. The action may already have been recorded. Retry the same request safely before another action.</p><button className="secondary-button mt-3" type="button" disabled={clock.isPending} onClick={() => clock.mutate(uncertain)}>Retry {labels[uncertain].toLowerCase()}</button></>}</div>}
  </section>
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-stone-500">{label}</dt><dd className="mt-1 text-base font-semibold text-stone-800">{children}</dd></div>
}

function clockTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
}

function EmployeeHistorySearch() {
  const { data: user } = useCurrentUser()
  const scope = user?.permissions.includes('attendance.read.all') ? 'all' : 'team'
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const employees = useQuery({ queryKey: [...attendanceKey, 'employees', scope, search], queryFn: ({ signal }) => getEmployees({ scope, search, status: '', departmentId: '', page: 1, pageSize: 20 }, signal) })
  return <section className="auth-panel mt-6" aria-labelledby="attendance-employees-title"><h2 id="attendance-employees-title" className="text-lg font-semibold">{scope === 'all' ? 'Employee histories' : 'My team histories'}</h2><form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setSearch(draft) }}><Field label="Search employee name or code" htmlFor="attendance-employee-search"><input id="attendance-employee-search" className="text-input" maxLength={100} value={draft} onChange={event => setDraft(event.target.value)} /></Field><button type="submit" className="secondary-button">Search histories</button></form>{employees.isPending && <p className="mt-4" role="status">Loading employees…</p>}{employees.isError && <PeopleError error={employees.error} />}<ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{employees.data?.items.map(employee => <li key={employee.id}><Link className="underline" to={`/app/attendance/employees/${employee.id}`}>{employee.firstName} {employee.lastName} ({employee.employeeCode})</Link></li>)}</ul>{employees.data?.total === 0 && <p className="mt-4 text-sm text-stone-500">No employees in this authorized scope.</p>}{employees.data && employees.data.total > employees.data.items.length && <p className="mt-3 text-sm text-stone-600">Showing the first 20 matches. Narrow your search to find another employee.</p>}</section>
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
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1
  return <section className="auth-panel mt-6" aria-labelledby="attendance-history-title">
    {showEmployeeSummary && employee && <section className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-5" aria-labelledby="attendance-employee-title">
      <div className="flex min-w-0 items-center gap-4">
        <span className="feature-icon text-lg font-semibold" aria-hidden="true">{employee.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')}</span>
        <div className="min-w-0"><p className="eyebrow !mb-1">Viewing attendance for</p><h2 id="attendance-employee-title" className="break-words text-lg font-semibold">{employee.fullName}</h2><p className="mt-1 flex flex-wrap gap-x-3 text-sm text-stone-600"><span>{employee.employeeCode}</span><span className="break-all">{employee.workEmail}</span></p></div>
      </div>
      <StatusBadge value={employee.status} />
    </section>}
    {showEmployeeSummary && query.data && !employee && <p className="info-note mb-5" role="status">Employee details are unavailable. Reload the page to identify the employee before reviewing these records.</p>}
    <h2 id="attendance-history-title" className="text-lg font-semibold">Session history</h2>
    <p className="mt-1 text-sm text-stone-500">The last 7 days load automatically. You can choose up to 366 days.</p>
    <form className="mt-4 grid items-start gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,15rem)_auto]" onSubmit={event => { event.preventDefault(); setFilters({ ...filters, from, to, page: 1 }) }}>
      <BsDateField label="History from (BS)" id="attendance-from" picker required value={from} onChange={setFrom} />
      <BsDateField label="History to (BS, inclusive)" id="attendance-to" picker required value={to} onChange={setTo} />
      <button className="primary-button justify-self-start sm:mt-7" type="submit" disabled={!validRange}>Load history</button>
    </form>
    <ApprovedLeaveSummary employeeId={employeeId} from={query.data?.from ?? ''} to={query.data?.to ?? ''} />
    {query.isFetching && <p className="mt-5" role="status">Loading recorded attendance…</p>}
    {query.isError && <PeopleError error={query.error} />}
    {query.data && <>
      <div className="mt-5 border-t border-stone-100 pt-4">
        <p className="text-sm text-stone-500" role="status">{query.data.total} day record(s)</p>
        {query.data.items.length > 0 && <div className={'mt-3 hidden rounded-lg bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-500 sm:grid ' + recordColumns} aria-hidden="true"><span>Date</span><span>Check-in</span><span>Check-out</span><span>Worked</span><span>Status</span></div>}
        <ul className="divide-y divide-stone-100">{query.data.items.map(record => <RecordRow key={record.id} record={record} />)}</ul>
        {query.data.items.length === 0 && <EmptyState>No attendance recorded in this range. Missing dates are not automatically classified as absences.</EmptyState>}
      </div>
      {pages > 1 && <nav className="mt-4 flex flex-wrap items-center justify-end gap-3 text-sm" aria-label="Attendance pagination"><button type="button" className="secondary-button" disabled={filters.page === 1 || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))}>Previous days</button><span>Page {query.data.page} of {pages}</span><button type="button" className="secondary-button" disabled={filters.page >= pages || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))}>Next days</button></nav>}
    </>}
  </section>
}

const recordColumns = 'sm:grid-cols-[1.4fr_1fr_1fr_1fr_1.2fr] sm:gap-3'

/** A time of day; the date is added only when it differs from the working date (overnight work). */
function RecordTime({ value, timeZone, workingDate }: { value: string; timeZone: string; workingDate: string }) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value))
  return <span className="block font-medium" title={attendanceInstant(value, timeZone)}>{clockTime(value, timeZone)}{day !== workingDate && <span className="ml-1 text-xs font-normal text-stone-500">(<BsDate value={day} />)</span>}</span>
}

function RecordRow({ record }: { record: AttendanceRecord }) {
  const { data: user } = useCurrentUser()
  const canRequest = user?.employeeId === record.employeeId && user.permissions.includes('attendance.correction.create')
  const label = (text: string) => <span className="block text-xs text-stone-500 sm:hidden">{text}</span>
  return <li className="px-3 py-3 text-sm">
    <div className={'grid grid-cols-2 items-start gap-3 ' + recordColumns}>
      <div className="col-span-2 sm:col-span-1"><h3 className="font-semibold"><BsDate value={record.workingDate} /></h3><p className="text-xs text-stone-500">{record.workingDate} AD</p></div>
      <div>{label('Check-in')}{record.sessions.map(session => <RecordTime key={session.id} value={session.checkInAtUtc} timeZone={record.timeZoneId} workingDate={record.workingDate} />)}</div>
      <div>{label('Check-out')}{record.sessions.map(session => session.checkOutAtUtc ? <RecordTime key={session.id} value={session.checkOutAtUtc} timeZone={record.timeZoneId} workingDate={record.workingDate} />
        : <span key={session.id} className={'block ' + (session.missedCheckOutAtUtc ? 'text-amber-800' : 'text-stone-500')} title={session.missedCheckOutAtUtc ? 'Not checked out by ' + attendanceInstant(session.missedCheckOutAtUtc, record.timeZoneId) : undefined}>{session.missedCheckOutAtUtc ? 'Missed' : 'Open'}</span>)}</div>
      <div>{label('Worked')}{elapsed(record.workedSeconds)}</div>
      <div><StatusBadge value={record.completeness}>{record.completeness === 'MissedCheckOut' ? 'Absent' : completenessLabel(record.completeness)}</StatusBadge>{record.sessions.some(session => session.source === 'Correction') && <span className="mt-1 block text-xs text-stone-500">Corrected</span>}</div>
    </div>
    {canRequest && record.sessions.map(session => <p key={session.id} className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {session.missedCheckOutAtUtc && !session.checkOutAtUtc && <Link className="font-medium underline" to={missingCheckOutLink(record.workingDate, session.id)}>Request missing check-out correction</Link>}
      <Link className="text-stone-600 underline" to={`/app/attendance-corrections/new?workingDate=${record.workingDate}&sessionId=${session.id}`}>Request correction{record.sessions.length > 1 ? ' for ' + clockTime(session.checkInAtUtc, record.timeZoneId) : ''}</Link>
    </p>)}
  </li>
}
