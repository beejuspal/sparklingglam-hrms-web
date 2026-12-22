import { ApprovedLeaveSummary } from '../attendance/ApprovedLeaveSummary'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState, PageHeader } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { getEmployees } from '../people/api'
import { BsDate } from './BsDateField'
import { calendarKey, cancelSelection, convertDate, getCalendar, getCalendarMetadata, getPeriods, getSelections, schedulingKey, selectHoliday, type CalendarDay } from './api'

const kindLabel: Record<CalendarDay['kind'], string> = { WorkingDay: 'Working day', Holiday: 'Holiday', WeeklyOff: 'Weekly day off', Conflict: 'Needs HR review', Unconfigured: 'No shift configured' }
const weekStarts = ['lg:col-start-1', 'lg:col-start-2', 'lg:col-start-3', 'lg:col-start-4', 'lg:col-start-5', 'lg:col-start-6', 'lg:col-start-7']
const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const ordinal = (value: string) => Date.parse(value + 'T00:00:00Z') / 86_400_000

export function CalendarPage() {
  const { employeeId } = useParams()
  const { data: user } = useCurrentUser()
  const canRead = !!user?.permissions.some(permission => ['attendance.read.own', 'attendance.read.team', 'attendance.read.all', 'scheduling.manage', 'holiday.manage'].includes(permission))
  const reviewScope = user?.permissions.includes('attendance.read.all') ? 'all' : user?.permissions.includes('attendance.read.team') ? 'team' : null
  const metadata = useQuery({ queryKey: [...calendarKey, 'metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal), enabled: canRead })
  const [monthDraft, setMonthDraft] = useState<string | null>(null)
  const [chosenMonth, setChosenMonth] = useState<string | null>(null)
  const month = chosenMonth ?? metadata.data?.todayBs.slice(0, 7) ?? ''
  const range = useQuery({ queryKey: [...calendarKey, 'month', month], enabled: canRead && /^\d{4}-\d{2}$/.test(month), queryFn: async ({ signal }) => {
    const first = await convertDate('bs', month + '-01', signal)
    const last = await convertDate('bs', month + '-' + String(first.daysInBsMonth).padStart(2, '0'), signal)
    return { from: first.ad, to: last.ad }
  }, staleTime: 3_600_000 })
  const calendar = useQuery({ queryKey: [...schedulingKey, 'calendar', employeeId ?? 'own', range.data], enabled: canRead && !!range.data && (!!employeeId || !!user?.employeeId), queryFn: ({ signal }) => getCalendar(employeeId ?? null, range.data!.from, range.data!.to, signal) })
  if (!canRead) return <NoAccess />
  const targetIsOwn = !employeeId || employeeId === user?.employeeId
  const draft = monthDraft ?? month
  return <>
    <PageHeader eyebrow="Your work calendar" title={employeeId ? 'Employee work calendar' : 'Work calendar'} description="Review configured workdays, holidays and special working dates in Bikram Sambat. Calendar rules are separate from recorded attendance and payroll." />
    {reviewScope && <EmployeeCalendarPicker scope={reviewScope} />}
    {metadata.isPending && <p role="status">Loading Bikram Sambat calendar…</p>}{metadata.isError && <PeopleError error={metadata.error} />}
    {!employeeId && !user?.employeeId && <p className="info-note">A linked employee profile is required to view a personal work calendar.</p>}
    {metadata.data && <form className="flex flex-wrap items-end gap-4" onSubmit={event => { event.preventDefault(); setChosenMonth(draft) }}><Field label="Calendar month (BS, YYYY-MM)" htmlFor="calendar-month"><input className="text-input" id="calendar-month" type="text" inputMode="numeric" maxLength={7} pattern="[0-9]{4}-[0-9]{2}" placeholder="2083-08" required value={draft} onChange={event => setMonthDraft(event.target.value)} /></Field><button className="primary-button" type="submit" disabled={!/^\d{4}-\d{2}$/.test(draft) || calendar.isFetching}>Load month</button><button className="secondary-button" type="button" onClick={() => { void calendar.refetch() }} disabled={!range.data || calendar.isFetching}>Refresh calendar</button><p className="text-xs text-stone-500">Supported: {metadata.data.minBs}–{metadata.data.maxBs}</p></form>}
    {range.isError && <PeopleError error={range.error} />}
    {(range.isFetching || calendar.isFetching) && <p className="mt-5" role="status">Loading configured calendar days…</p>}{calendar.isError && <PeopleError error={calendar.error} />}
    {calendar.data && <>
      {!targetIsOwn && calendar.data.employee && <section className="auth-panel mt-6" aria-labelledby="calendar-employee-title"><p className="eyebrow">Viewing calendar for</p><h2 id="calendar-employee-title" className="text-xl font-semibold">{calendar.data.employee.fullName}</h2><p className="mt-2 text-sm text-stone-600">{calendar.data.employee.employeeCode} · {calendar.data.employee.workEmail}</p></section>}
      <p className="mt-5 text-xs text-stone-500">Special working days take precedence. Applicable mandatory or selected optional holidays override the configured workweek. Paid/unpaid conflicts need HR review; no weekend is assumed.</p>
      <ApprovedLeaveSummary employeeId={employeeId ?? null} from={calendar.data.from} to={calendar.data.to} />{targetIsOwn && user?.permissions.includes('holiday.select.own') && metadata.data && <OptionalHolidays days={calendar.data.days} today={metadata.data.todayAd} />}
      <div className="mt-6 hidden grid-cols-7 gap-2 lg:grid" aria-hidden="true">{weekdayNames.map(day => <p className="px-2 text-xs font-semibold text-stone-500" key={day}>{day.slice(0, 3)}</p>)}</div>
      <ol className="day-grid mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-7" aria-label={'Work calendar for ' + month + ' BS'}>{calendar.data.days.map((day, index) => {
        const bsDay = ordinal(day.date) - ordinal(range.data!.from) + 1
        const isoDay = (new Date(day.date + 'T00:00:00Z').getUTCDay() + 6) % 7
        const dayOff = day.kind === 'Holiday' || day.kind === 'WeeklyOff'
        return <li className={'min-w-0 rounded-lg border border-stone-200 bg-white p-3 ' + (dayOff ? 'text-red-700 [&_p]:text-red-700 ' : '') + (index === 0 ? weekStarts[isoDay] : '')} key={day.date}>
          <div className="flex items-start justify-between gap-2"><p className="text-lg font-semibold">{bsDay}</p>{metadata.data?.todayAd === day.date && <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Today</span>}</div><p className="mt-1 text-xs text-stone-500 lg:sr-only">{month + '-' + String(bsDay).padStart(2, '0')} BS · {weekdayNames[isoDay]}</p><h2 className={'mt-2 text-sm font-semibold ' + (day.kind === 'Conflict' ? 'text-red-800' : '')}>{kindLabel[day.kind]}</h2>{day.shiftName && <p className="mt-2 break-words text-xs text-stone-600">{day.shiftName}<span className="lg:sr-only"> · {day.timeZoneId}</span></p>}{day.holidayNames.map((name, offset) => <p className="mt-2 break-words text-xs text-stone-700" key={offset}>{name}</p>)}{day.isPaid !== null && <p className={'mt-2 text-xs text-stone-500' + (day.isPaid ? ' lg:sr-only' : '')}>{day.isPaid ? 'Paid calendar day' : 'Unpaid calendar day'}</p>}{day.detail && <p className="mt-3 break-words text-xs leading-relaxed text-stone-600">{day.detail}</p>}
        </li>
      })}</ol>{calendar.data.days.length === 0 && <EmptyState>No calendar days returned for this range.</EmptyState>}
    </>}
  </>
}

function EmployeeCalendarPicker({ scope }: { scope: 'all' | 'team' }) {
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const employees = useQuery({ queryKey: [...schedulingKey, 'calendar-employees', scope, search], queryFn: ({ signal }) => getEmployees({ scope, search, status: '', departmentId: '', page: 1, pageSize: 20 }, signal) })
  return <section className="auth-panel mb-6" aria-labelledby="calendar-picker-title"><h2 id="calendar-picker-title" className="text-xl font-semibold">{scope === 'all' ? 'Employee calendars' : 'My team calendars'}</h2><form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setSearch(draft) }}><Field label="Search employee name or code" htmlFor="calendar-employee-search"><input className="text-input" id="calendar-employee-search" value={draft} maxLength={100} onChange={event => setDraft(event.target.value)} /></Field><button className="secondary-button" type="submit">Search calendars</button></form>{employees.isPending && <p className="mt-4" role="status">Loading employees…</p>}{employees.isError && <PeopleError error={employees.error} />}<ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{employees.data?.items.map(employee => <li key={employee.id}><Link className="underline" to={'/app/calendar/employees/' + encodeURIComponent(employee.id)}>{employee.firstName} {employee.lastName} ({employee.employeeCode})</Link></li>)}</ul>{employees.data?.total === 0 && <p className="mt-4 text-sm">No employees in this authorized scope.</p>}{employees.data && employees.data.total > employees.data.items.length && <p className="mt-3 text-sm text-stone-600">Showing the first 20 matches. Narrow your search to find another employee.</p>}</section>
}

function OptionalHolidays({ days, today }: { days: CalendarDay[]; today: string }) {
  const client = useQueryClient()
  const [periodId, setPeriodId] = useState('')
  const [notice, setNotice] = useState('')
  const periods = useQuery({ queryKey: [...schedulingKey, 'periods'], queryFn: ({ signal }) => getPeriods(signal) })
  const selections = useQuery({ queryKey: [...schedulingKey, 'optional-selections', periodId], queryFn: ({ signal }) => getSelections(periodId, signal), enabled: !!periodId })
  const choose = useMutation({ retry: false, mutationFn: (input: { holidayId: string; date: string; periodId: string }) => selectHoliday(input), onSuccess: async () => { await client.invalidateQueries({ queryKey: schedulingKey }); setNotice('Optional holiday selected.') } })
  const cancel = useMutation({ retry: false, mutationFn: ({ id, version }: { id: string; version: string }) => cancelSelection(id, version), onSuccess: async () => { await client.invalidateQueries({ queryKey: schedulingKey }); setNotice('Optional holiday selection cancelled.') } })
  const leavePeriods = periods.data?.filter(period => period.kind === 'Leave') ?? []
  const period = leavePeriods.find(item => item.id === periodId)
  const active = selections.data?.filter(selection => selection.status === 'Selected') ?? []
  const choices = days.filter(day => day.date >= today && day.optionalHolidays.length > 0 && (!period || (day.date >= period.from && day.date < period.to)))
  return <section className="auth-panel mt-6" aria-labelledby="optional-holidays-title"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="eyebrow">Your holiday choices</p><h2 id="optional-holidays-title" className="text-xl font-semibold">Optional holidays</h2></div><Field label="Leave-year period" htmlFor="optional-period"><select className="text-input" id="optional-period" value={periodId} onChange={event => { setPeriodId(event.target.value); setNotice('') }}><option value="">Choose a configured leave period…</option>{leavePeriods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field></div>
    <p className="mt-3 text-sm leading-relaxed text-stone-600">Selections use the optional-holiday quota configured on your shift and an explicit leave-year period. Changes are allowed only for today/future dates before attendance is recorded.</p>{period && <p className="mt-3 text-xs text-stone-500"><BsDate value={period.from} /> → <BsDate value={period.to} /> (exclusive)</p>}
    {periods.isError && <PeopleError error={periods.error} />}{periods.data && leavePeriods.length === 0 && <p className="info-note mt-4">HR must configure a leave-year period before optional holidays can be selected.</p>}{notice && <p className="mt-4 text-sm text-emerald-800" role="status">{notice}</p>}{selections.isError && <PeopleError error={selections.error} />}{choose.isError && <PeopleError error={choose.error} />}{cancel.isError && <PeopleError error={cancel.error} />}
    {periodId && <><p className="mt-5 text-sm text-stone-600">{active.length} selected in this leave period.</p>{selections.isFetching && <p className="mt-3" role="status">Loading optional selections…</p>}<ul className="mt-4 space-y-3">{active.map(selection => <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-100 p-3" key={selection.id}><div><p className="text-sm font-medium">{days.flatMap(day => day.optionalHolidays).find(holiday => holiday.id === selection.holidayId)?.name ?? 'Selected optional holiday'}</p><p className="mt-1 text-xs text-stone-500"><BsDate value={selection.date} /></p></div><button className="secondary-button" type="button" disabled={cancel.isPending || choose.isPending || selection.date < today} onClick={() => cancel.mutate({ id: selection.id, version: selection.version })}>Cancel selection</button></li>)}</ul>
      <ul className="mt-5 space-y-3">{choices.flatMap(day => day.optionalHolidays.map(holiday => ({ day, holiday }))).filter(({ day, holiday }) => !active.some(selection => selection.holidayId === holiday.id && selection.date === day.date)).map(({ day, holiday }) => <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-100 p-3" key={day.date + holiday.id}><div><p className="text-sm font-medium">{holiday.name}</p><p className="mt-1 text-xs text-stone-500"><BsDate value={day.date} /> · {holiday.isPaid ? 'Paid' : 'Unpaid'} · Shift quota {day.optionalHolidayQuota}</p></div><button className="secondary-button" type="button" disabled={choose.isPending || cancel.isPending || selections.isFetching || !selections.data || day.optionalHolidayQuota < 1 || day.kind === 'Conflict'} onClick={() => choose.mutate({ holidayId: holiday.id, date: day.date, periodId })}>Select optional holiday</button></li>)}</ul>{choices.length === 0 && <p className="mt-4 text-sm text-stone-500">No applicable future optional holidays in the displayed month and selected period.</p>}</>}
  </section>
}
