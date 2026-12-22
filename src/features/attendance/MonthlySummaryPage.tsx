import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { z } from 'zod'
import { EmptyState, PageHeader } from '../../components/shared/WorkspaceUI'
import { apiRequest } from '../../services/api-client'
import { useCurrentUser } from '../auth/api'
import { downloadCsv } from '../../services/download'
import { NoAccess, PeopleError } from '../people/shared'
import { calendarKey, getCalendarMetadata } from '../scheduling/api'
import { attendanceKey } from './api'

const count = z.number().min(0)
const rowSchema = z.object({ employeeId: z.string(), employeeCode: z.string(), employeeName: z.string(), daysWorked: count, absentDays: count, paidLeaveDays: count, unpaidLeaveDays: count, pendingLeaveDays: count, weeklyOffs: count, holidays: count, noShiftDays: count })
const summarySchema = z.object({ bsYear: z.number(), bsMonth: z.number(), from: z.iso.date(), to: z.iso.date(), today: z.iso.date(), items: z.array(rowSchema) })
const columns = [
  ['daysWorked', 'Days worked'], ['absentDays', 'Absent'], ['paidLeaveDays', 'Paid leave'], ['unpaidLeaveDays', 'Unpaid leave'],
  ['pendingLeaveDays', 'Leave waiting'], ['weeklyOffs', 'Weekly offs'], ['holidays', 'Holidays'], ['noShiftDays', 'No shift'],
] as const

export function MonthlySummaryPage() {
  const { data: user } = useCurrentUser()
  const canRead = !!user?.permissions.some(permission => ['attendance.read.own', 'attendance.read.team', 'attendance.read.all'].includes(permission))
  // null means the server's current BS month.
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null)
  const metadata = useQuery({ queryKey: [...calendarKey, 'metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal), enabled: canRead })
  const summary = useQuery({
    queryKey: [...attendanceKey, 'monthly-summary', month],
    queryFn: async ({ signal }) => summarySchema.parse(await apiRequest('/api/v1/attendance/monthly-summary' + (month ? `?bsYear=${month.year}&bsMonth=${month.month}` : ''), { signal, renewSession: true })),
    enabled: canRead,
  })
  if (!canRead) return <NoAccess />
  const shown = month ?? (summary.data ? { year: summary.data.bsYear, month: summary.data.bsMonth } : null)
  function move(by: number) {
    if (!shown) return
    const index = shown.year * 12 + shown.month - 1 + by
    setMonth({ year: Math.floor(index / 12), month: index % 12 + 1 })
  }
  const title = shown ? `${metadata.data?.months.find(item => item.value === shown.month)?.name ?? 'Month ' + shown.month} ${shown.year} BS` : 'Loading month…'
  return <>
    <PageHeader eyebrow="Attendance" title="Monthly summary" description="Days worked, absences, leave and days off for each employee in a Nepali month." actions={summary.data && summary.data.items.length > 0 ? <button className="secondary-button" type="button" onClick={() => { const data = summary.data!; downloadCsv('monthly-summary-' + data.bsYear + '-' + String(data.bsMonth).padStart(2, '0') + '.csv', [['Employee code', 'Employee', ...columns.map(([, label]) => label)], ...data.items.map(row => [row.employeeCode, row.employeeName, ...columns.map(([key]) => row[key])])]) }}>Download CSV</button> : undefined} />
    <div className="mt-6 flex flex-wrap items-center gap-4">
      <button className="secondary-button" type="button" disabled={!shown} onClick={() => move(-1)}>Previous month</button>
      <h2 className="text-xl font-semibold" aria-live="polite">{title}</h2>
      <button className="secondary-button" type="button" disabled={!shown} onClick={() => move(1)}>Next month</button>
    </div>
    {summary.isPending && <p className="mt-5" role="status">Loading monthly summary…</p>}
    {summary.isError && <PeopleError error={summary.error} />}
    {summary.data && <>
      <p className="mt-4 text-sm text-stone-600">{summary.data.from} to {summary.data.to} AD. Days worked and absences are counted up to today; leave, weekly offs and holidays cover the whole month. Today is not marked absent.</p>
      {summary.data.items.length === 0 ? <EmptyState>No employees to show for this month.</EmptyState> :
        <div className="auth-panel mt-4 overflow-x-auto" role="region" aria-label="Scrollable monthly summary" tabIndex={0}>
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">Monthly totals per employee for {title}</caption>
            <thead><tr className="border-b border-stone-200"><th className="p-3">Employee</th>{columns.map(([key, label]) => <th className="p-3 text-right" key={key}>{label}</th>)}</tr></thead>
            <tbody>{summary.data.items.map(row => <tr className="border-b border-stone-100" key={row.employeeId}>
              <th scope="row" className="p-3 font-medium"><Link className="underline" to={row.employeeId === user?.employeeId ? '/app/attendance' : '/app/attendance/employees/' + encodeURIComponent(row.employeeId)}>{row.employeeName}</Link><span className="block text-xs text-stone-500">{row.employeeCode}</span></th>
              {columns.map(([key]) => <td className={'p-3 text-right ' + (key === 'absentDays' && row[key] > 0 ? 'font-semibold text-red-700' : '')} key={key}>{row[key]}</td>)}
            </tr>)}</tbody>
          </table>
        </div>}
    </>}
  </>
}
