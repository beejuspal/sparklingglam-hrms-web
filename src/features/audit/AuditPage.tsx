import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { EmptyState, PageHeader } from '../../components/shared/WorkspaceUI'
import { apiRequest } from '../../services/api-client'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'

const sources = ['People', 'Scheduling', 'Leave', 'Corrections', 'Payroll', 'Sign-in'] as const
const pageSchema = z.object({
  items: z.array(z.object({ atUtc: z.string(), source: z.string(), action: z.string(), actor: z.string().nullable(), outcome: z.string().nullable() })),
  total: z.number(), page: z.number(), pageSize: z.number(),
})
const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** "employee.updated" or "SubmittedForApproval" becomes "Employee updated" or "Submitted for approval". */
const readable = (action: string) => { const text = action.replace(/[._-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1) }

/** SuperAdmin only: who did what and when. It never shows pay amounts or request reasons. */
export function AuditPage() {
  const { data: user } = useCurrentUser()
  const allowed = !!user?.permissions.includes('users.manage')
  const [source, setSource] = useState('')
  const [page, setPage] = useState(1)
  const log = useQuery({ queryKey: ['audit', source, page], enabled: allowed, queryFn: async ({ signal }) => pageSchema.parse(await apiRequest('/api/v1/audit?page=' + page + (source ? '&source=' + encodeURIComponent(source) : ''), { signal, renewSession: true })) })
  if (!allowed) return <NoAccess />
  const pages = log.data ? Math.max(1, Math.ceil(log.data.total / log.data.pageSize)) : 1
  return <>
    <PageHeader eyebrow="Administration" title="Activity log" description="Who changed what, newest first. Times are Nepal time." />
    <form className="mt-6 flex flex-wrap items-end gap-4" onSubmit={event => event.preventDefault()}>
      <Field label="Area" htmlFor="audit-source"><select id="audit-source" className="text-input" value={source} onChange={event => { setSource(event.target.value); setPage(1) }}><option value="">All areas</option>{sources.map(value => <option key={value} value={value}>{value}</option>)}</select></Field>
      <button className="secondary-button" type="button" disabled={log.isFetching} onClick={() => { void log.refetch() }}>Refresh</button>
    </form>
    {log.isPending && <p className="mt-5" role="status">Loading activity…</p>}
    {log.isError && <PeopleError error={log.error} />}
    {log.data?.items.length === 0 && <EmptyState>No activity in this area yet.</EmptyState>}
    {!!log.data?.items.length && <div className="auth-panel mt-4 overflow-x-auto" role="region" aria-label="Scrollable activity log" tabIndex={0}>
      <table className="w-full min-w-[560px] text-left text-sm">
        <caption className="sr-only">Recent activity</caption>
        <thead><tr className="border-b border-stone-200"><th className="p-3">When</th><th className="p-3">Area</th><th className="p-3">Action</th><th className="p-3">By</th></tr></thead>
        <tbody>{log.data.items.map((entry, index) => <tr className="border-b border-stone-100" key={index}>
          <td className="whitespace-nowrap p-3">{when.format(new Date(entry.atUtc))}</td><td className="p-3">{entry.source}</td>
          <td className="p-3">{readable(entry.action)}{entry.outcome && <span className="text-stone-500"> · {readable(entry.outcome)}</span>}</td><td className="p-3">{entry.actor ?? 'System'}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {log.data && pages > 1 && <nav className="mt-4 flex flex-wrap items-center justify-end gap-3 text-sm" aria-label="Activity pagination"><button type="button" className="secondary-button" disabled={page === 1 || log.isFetching} onClick={() => setPage(value => value - 1)}>Newer</button><span>Page {log.data.page} of {pages}</span><button type="button" className="secondary-button" disabled={page >= pages || log.isFetching} onClick={() => setPage(value => value + 1)}>Older</button></nav>}
  </>
}
