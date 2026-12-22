import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { BsDate } from '../scheduling/BsDateField'
import { decideRequest, downloadEvidence, getDeliveries, getRequest, leaveKey, retryDeliveries, type LeaveRequest, type RequestAction } from './api'
import { leaveLabel, leaveUnits } from './format'

export function LeaveRequestPage() {
  const { id = '' } = useParams()
  const { data: user } = useCurrentUser()
  const client = useQueryClient()
  const canRead = !!user?.permissions.some(permission => ['leave.read.own', 'leave.read.team', 'leave.read.all', 'leave.request.create', 'leave.request.approve', 'leave.request.manage'].includes(permission))
  const query = useQuery({ queryKey: [...leaveKey, 'request', id], queryFn: ({ signal }) => getRequest(id, signal), enabled: canRead && !!id })
  const [notice, setNotice] = useState('')
  const download = useMutation({ retry: false, mutationFn: downloadEvidence })
  if (!canRead) return <NoAccess />
  if (query.isPending) return <p role="status">Loading authorized leave request…</p>
  if (query.isError) return <section className="auth-panel"><PeopleError error={query.error} /><button className="secondary-button mt-4" onClick={() => { void query.refetch() }}>Reload request</button></section>
  const { request, days, history } = query.data
  const own = user?.employeeId === request.employeeId
  const isAdmin = !own && !!user?.permissions.includes('leave.request.approve') && user.permissions.includes('leave.request.manage')
  const canDecide = request.status === 'Pending' && isAdmin
  const canCancelApproved = request.status === 'Approved' && isAdmin
  const canCancel = request.status === 'Pending' && own && !!user?.permissions.includes('leave.request.create')
  async function saved(message: string) { await client.invalidateQueries({ queryKey: leaveKey }); setNotice(message) }
  return <>
    <PageHeader eyebrow="Time away" title="Leave request" description="Review the requested dates, reason and recorded decision." back={{ to: '/app/leave', label: 'Back to leave requests' }} actions={<button className="secondary-button" disabled={query.isFetching} onClick={() => { void query.refetch(); setNotice('') }}>Reload latest request</button>} />
    {notice && <p className="info-note mt-5" role="status">{notice}</p>}
    <div className="sheet mt-6">
    {!own && <section className="auth-panel mt-6" aria-labelledby="leave-employee-title"><p className="eyebrow">Viewing leave for</p><h2 id="leave-employee-title" className="mt-2 text-xl font-semibold">{request.employeeName}</h2><p className="mt-2 text-sm text-stone-600">Employee code · {request.employeeCode}</p></section>}
    <section className="auth-panel mt-6" aria-labelledby="leave-request-summary"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 id="leave-request-summary" className="text-xl font-semibold"><BsDate value={request.startDate} />{request.endDate !== request.startDate && <> → <BsDate value={request.endDate} /></>}</h2><p className="mt-3 text-sm">{request.dayPart === 'Full' ? 'Full day(s)' : request.dayPart + ' half day'} · {leaveUnits(request.requestedDays)} requested day(s)</p><p className="mt-2 text-sm text-stone-600">{request.workingDays === null ? 'Working-day count unavailable; calendar setup is not required to submit.' : leaveUnits(request.workingDays) + ' configured working day(s)'}</p></div><StatusBadge value={request.status}>{leaveLabel(request.status)}</StatusBadge></div>
      <h3 className="mt-6 font-semibold">Reason for leave</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-700">{request.reason}</p>{request.remarks && <><h3 className="mt-5 font-semibold">Decision remarks</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm">{request.remarks}</p></>}
      {request.warnings.map((warning, index) => <p className="info-note mt-4" key={index}>{warning}</p>)}
      {request.attachmentId && <div className="mt-5"><button className="secondary-button" disabled={download.isPending} onClick={() => download.mutate(request.attachmentId!)}>{download.isPending ? 'Loading private document…' : 'Download supporting document'}</button>{download.isError && <PeopleError error={download.error} />}</div>}
      <p className="info-note mt-5">{request.status === 'Rejected' ? 'This request was rejected. The dates remain normal working dates. Attendance follows actual check-in and checkout; rejection does not mark absence or unpaid leave.' : 'Leave decisions do not overwrite recorded check-in or checkout times. No paid/unpaid outcome is calculated here.'}</p>
    </section>
    <details className="auth-panel mt-6"><summary className="cursor-pointer font-semibold">Requested dates</summary><ul className="mt-4 space-y-3">{days.map(day => <li className="text-sm" key={day.date}><BsDate value={day.date} /> · {day.dayPart} · {leaveUnits(day.requestedUnits)} requested day(s){day.workingUnits !== null && <> · {leaveUnits(day.workingUnits)} working day(s)</>}</li>)}</ul></details>
    {canDecide && <DecisionForm key={request.version} request={request} onSaved={saved} />}
    {canCancel && <CancelForm key={request.version} request={request} onSaved={saved} />}
    {canCancelApproved && <CancelApprovedForm key={request.version} request={request} onSaved={saved} />}
    {user?.permissions.includes('leave.request.manage') && <DeliveryPanel request={request} />}
    <section className="auth-panel mt-6" aria-labelledby="leave-history-title"><h2 id="leave-history-title" className="text-xl font-semibold">Request history</h2><ol className="mt-5 space-y-4">{history.map(entry => <li className="border-l-2 border-stone-200 pl-4" key={entry.id}><p className="font-medium">{leaveLabel(entry.action)}</p><p className="mt-1 text-xs text-stone-500">{new Date(entry.createdAtUtc).toLocaleString()} · {entry.actorUserId === user?.id ? 'You' : 'Authorized account'}</p>{entry.remarks && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.remarks}</p>}</li>)}</ol>{history.length === 0 && <p className="mt-4 text-sm">No history entries available.</p>}</section>
    </div>
  </>
}

function DecisionForm({ request, onSaved }: { request: LeaveRequest; onSaved: (message: string) => Promise<void> }) {
  const [action, setAction] = useState<'' | 'approve' | 'reject'>('')
  const [remarks, setRemarks] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => decideRequest(request.id, action as RequestAction, { version: request.version, remarks: remarks.trim() || null }), onSuccess: result => onSaved('Decision recorded: ' + leaveLabel(result.status) + '.') })
  return <form className="auth-panel mt-6" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><fieldset disabled={mutation.isPending} className="min-w-0 space-y-5"><legend className="text-xl font-semibold">Manager or HR decision</legend><Field label="Decision" htmlFor="leave-decision"><select id="leave-decision" className="text-input" required value={action} onChange={event => setAction(event.target.value as typeof action)}><option value="">Choose a decision…</option><option value="approve">Approve leave</option><option value="reject">Reject leave</option></select></Field><Field label="Decision remarks" htmlFor="leave-decision-remarks"><textarea id="leave-decision-remarks" className="text-input" rows={3} required={action === 'reject'} maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field><p className="text-sm text-stone-600">A rejection requires a reason and leaves attendance to actual clocking. The server checks your team or HR authority and prevents self-approval.</p>{mutation.isError && <PeopleError error={mutation.error} />}<button className="primary-button" type="submit" disabled={!action || (action === 'reject' && !remarks.trim())}>{mutation.isPending ? 'Recording decision…' : 'Record decision'}</button></fieldset></form>
}

function CancelForm({ request, onSaved }: { request: LeaveRequest; onSaved: (message: string) => Promise<void> }) {
  const [remarks, setRemarks] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => decideRequest(request.id, 'cancel', { version: request.version, remarks: remarks.trim() || null }), onSuccess: () => onSaved('Pending request cancelled.') })
  return <form className="auth-panel mt-6" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><fieldset disabled={mutation.isPending} className="min-w-0 space-y-4"><legend className="text-xl font-semibold">Cancel your pending request</legend><Field label="Cancellation remarks (optional)" htmlFor="leave-cancel-remarks"><textarea id="leave-cancel-remarks" className="text-input" rows={3} maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field>{mutation.isError && <PeopleError error={mutation.error} />}<button className="secondary-button" type="submit">{mutation.isPending ? 'Cancelling request…' : 'Cancel pending request'}</button></fieldset></form>
}

function CancelApprovedForm({ request, onSaved }: { request: LeaveRequest; onSaved: (message: string) => Promise<void> }) {
  const [remarks, setRemarks] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => decideRequest(request.id, 'cancel', { version: request.version, remarks: remarks.trim() }), onSuccess: () => onSaved('Approved leave cancelled. The days are back in the balance.') })
  return <form className="auth-panel mt-6" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><fieldset disabled={mutation.isPending} className="min-w-0 space-y-4"><legend className="text-xl font-semibold">Cancel approved leave</legend><p className="text-sm text-stone-600">The days go back to the employee’s balance. Any of these days without attendance will then count as absent. This cannot be undone.</p><Field label="Reason for cancelling" htmlFor="leave-approved-cancel-remarks"><textarea id="leave-approved-cancel-remarks" className="text-input" rows={3} required maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field>{mutation.isError && <PeopleError error={mutation.error} />}<button className="secondary-button" type="submit" disabled={!remarks.trim()}>{mutation.isPending ? 'Cancelling leave…' : 'Cancel approved leave'}</button></fieldset></form>
}

function DeliveryPanel({ request }: { request: LeaveRequest }) {
  const client = useQueryClient()
  const [remarks, setRemarks] = useState('')
  const query = useQuery({ queryKey: [...leaveKey, 'deliveries', request.id], queryFn: ({ signal }) => getDeliveries(request.id, signal) })
  const retry = useMutation({ retry: false, mutationFn: () => retryDeliveries(request.id, { version: request.version, remarks: remarks.trim() }), onSuccess: async () => { await client.invalidateQueries({ queryKey: [...leaveKey, 'deliveries', request.id] }); setRemarks('') } })
  return <section className="auth-panel mt-6" aria-labelledby="leave-delivery-title"><h2 id="leave-delivery-title" className="text-xl font-semibold">Email delivery</h2><p className="mt-2 text-sm text-stone-600">Delivery is separate from the saved leave decision. Failed deliveries can be retried with an audited reason.</p>{query.isFetching && <p className="mt-3" role="status">Loading delivery status…</p>}{query.isError && <PeopleError error={query.error} />}<ul className="mt-4 space-y-2">{query.data?.map((delivery, index) => <li className="text-sm" key={delivery.id}>Notification {index + 1} · {delivery.status} · {delivery.attemptCount} attempt(s){delivery.safeFailureCode && <> · {delivery.safeFailureCode}</>}</li>)}</ul>{query.data?.length === 0 && <p className="mt-3 text-sm">No queued notifications.</p>}{query.data?.some(delivery => delivery.status === 'Failed') && <form className="mt-5 space-y-3" onSubmit={event => { event.preventDefault(); retry.mutate() }}><Field label="Email retry reason" htmlFor="leave-email-retry-reason"><textarea id="leave-email-retry-reason" className="text-input" required maxLength={2000} value={remarks} disabled={retry.isPending} onChange={event => setRemarks(event.target.value)} /></Field><button className="secondary-button" type="submit" disabled={retry.isPending || !remarks.trim()}>{retry.isPending ? 'Scheduling retry…' : 'Retry failed notifications'}</button></form>}{retry.isError && <PeopleError error={retry.error} />}{retry.data && <p className="mt-3 text-sm" role="status">{retry.data.retried} failed notification(s) scheduled for retry.</p>}</section>
}
