import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { z } from 'zod'
import { apiRequest } from '../../services/api-client'
import { useCurrentUser } from '../auth/api'
import { PeopleError } from '../people/shared'
import { BsDate } from '../scheduling/BsDateField'

const approvedDay = z.object({ date: z.iso.date(), dayPart: z.enum(['Full', 'AM', 'PM']), units: z.number().min(0).max(1), requestId: z.string() })

/** Approved leave is a separate dated projection; clock records retain their original facts. */
export function ApprovedLeaveSummary({ employeeId, from, to }: { employeeId: string | null; from: string; to: string }) {
  const { data: user } = useCurrentUser()
  const own = !employeeId || employeeId === user?.employeeId
  const canRead = own ? !!user?.employeeId && !!user.permissions.includes('leave.read.own') : !!user?.permissions.some(permission => ['leave.read.team', 'leave.read.all'].includes(permission))
  return canRead && from && to ? <ApprovedLeaveData employeeId={own ? null : employeeId} from={from} to={to} /> : null
}

function ApprovedLeaveData({ employeeId, from, to }: { employeeId: string | null; from: string; to: string }) {
  const leave = useQuery({
    queryKey: ['leave', 'approved-days', employeeId ?? 'own', from, to],
    queryFn: async ({ signal }) => z.object({ items: z.array(approvedDay) }).parse(await apiRequest('/api/v1/leave/' + (employeeId ? 'employees/' + encodeURIComponent(employeeId) : 'me') + '/approved-days?' + new URLSearchParams({ from, to }), { signal, renewSession: true })),
  })
  return <section className="auth-panel my-6" aria-label="Approved leave in this date range">
    <h2 className="text-lg font-semibold">Approved leave</h2>
    <p className="mt-2 text-sm text-stone-600">Approved leave is shown alongside attendance. Recorded check-in and checkout times are preserved.</p>
    {leave.isPending && <p className="mt-3" role="status">Loading approved leave…</p>}
    {leave.isError && <PeopleError error={leave.error} />}
    {leave.data && leave.data.items.length === 0 && <p className="mt-3 text-sm text-stone-500">No approved leave in this date range.</p>}
    <ul className="mt-4 space-y-3">{leave.data?.items.map(day => <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-100 p-3" key={day.requestId + day.date + day.dayPart}>
      <div><p className="text-sm font-medium">Leave · {day.dayPart === 'Full' ? 'Full day' : day.dayPart} · {day.units} day(s)</p><p className="mt-1 text-xs text-stone-500"><BsDate value={day.date} /></p></div>
      <Link className="text-sm underline" to={'/app/leave/requests/' + encodeURIComponent(day.requestId)}>View leave request</Link>
    </li>)}</ul>
  </section>
}
