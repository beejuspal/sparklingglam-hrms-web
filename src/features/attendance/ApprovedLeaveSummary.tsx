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
  return <section className="mt-5 border-t border-stone-100 pt-4" aria-label="Approved leave in this date range">
    <h3 className="text-sm font-semibold">Approved leave</h3>
    {leave.isPending && <p className="mt-1 text-sm" role="status">Loading approved leave…</p>}
    {leave.isError && <PeopleError error={leave.error} />}
    {leave.data && leave.data.items.length === 0 && <p className="mt-1 text-sm text-stone-500">No approved leave in this date range.</p>}
    <ul className="divide-y divide-stone-100">{leave.data?.items.map(day => <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm" key={day.requestId + day.date + day.dayPart}>
      <span className="font-medium"><BsDate value={day.date} /></span>
      <span className="text-stone-600">Leave · {day.dayPart === 'Full' ? 'Full day' : day.dayPart} · {day.units} day(s)</span>
      <Link className="ml-auto underline" to={'/app/leave/requests/' + encodeURIComponent(day.requestId)}>View leave request</Link>
    </li>)}</ul>
  </section>
}
